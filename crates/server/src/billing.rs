//! Stripe Checkout, Customer Portal, and webhook-reconciled plan entitlements
//! and credit top-ups.
//!
//! The browser only receives redirect URLs. It never decides whether a bot has
//! paid access: handlers and the runtime read the subscription state persisted
//! from signed Stripe webhooks.

use disblock_program::Bilingual;
use std::collections::HashMap;

use axum::body::Bytes;
use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode};
use axum::{Json, Router, routing};
use ring::hmac;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use sqlx::{PgExecutor, PgPool};
use time::OffsetDateTime;
use uuid::Uuid;

use crate::AppState;
use crate::auth::CurrentUser;
use crate::config::{PlanPrices, StripeConfig};
use crate::referrals;
use disblock_core::credits::{self, Wallet};
use disblock_core::error::ApiError;
use disblock_core::guards;
use disblock_core::plans::{
    BotPlan, CREDIT_BLOCK_CENTS, CREDIT_BLOCK_EXECUTIONS, CREDIT_TOP_UPS_CENTS, Limits,
    MAX_CREDIT_CAP_CENTS, Plan, plan_set_by_admin,
};

const STRIPE_API: &str = "https://api.stripe.com/v1";
const STRIPE_API_VERSION: &str = "2026-02-25.clover";
const WEBHOOK_TOLERANCE_SECONDS: i64 = 300;
/// How long repeated checkout clicks share one Checkout Session.
const CHECKOUT_KEY_WINDOW_SECONDS: i64 = 600;

/// Close the Stripe customer before account deletion so a paid subscription
/// cannot outlive the service account it belongs to.
pub async fn delete_customer(state: &AppState, user_id: Uuid) -> Result<(), ApiError> {
    let Some(customer) = stored_customer(&state.db, user_id).await? else {
        return Ok(());
    };
    let stripe = stripe_config(state)?;
    let response = state
        .http
        .delete(format!("{STRIPE_API}/customers/{customer}"))
        .basic_auth(&stripe.secret_key, Some(""))
        .header("Stripe-Version", STRIPE_API_VERSION)
        .send()
        .await
        .map_err(|error| ApiError::BillingProvider(error.to_string()))?;
    if response.status().is_success() {
        return Ok(());
    }
    let failure = StripeFailure::read(response, "DELETE /customers").await;
    // Deleted from the dashboard, or opened with another account's key: there
    // is no subscription left to outlive the account.
    if failure.is_missing("id") || failure.is_missing("customer") {
        Ok(())
    } else {
        Err(failure.into())
    }
}

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/billing/plans", routing::get(plans))
        .route("/billing/bots/{id}", routing::get(status))
        .route(
            "/billing/bots/{id}/credit-cap",
            routing::put(set_credit_cap),
        )
        .route("/billing/checkout", routing::post(checkout))
        .route("/billing/account", routing::get(account))
        .route("/billing/credits", routing::post(buy_credits))
        .route("/billing/portal", routing::post(portal))
        // This route intentionally has no session extractor. Stripe signs the
        // exact raw request body before it reaches JSON deserialization.
        .route("/stripe/webhook", routing::post(webhook))
}

#[derive(Deserialize)]
struct CheckoutRequest {
    bot_id: Uuid,
    plan: Plan,
    /// Monthly unless the customer picks yearly billing.
    #[serde(default)]
    interval: BillingInterval,
}

#[derive(Deserialize)]
struct CreditsRequest {
    /// One of `plans::CREDIT_TOP_UPS_CENTS`.
    amount_cents: i64,
}

#[derive(Deserialize)]
struct CreditCapRequest {
    /// `null` removes the cap; leaving the field out is an error.
    #[serde(deserialize_with = "Option::deserialize")]
    cap_cents: Option<i64>,
}

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
enum BillingInterval {
    #[default]
    Month,
    Year,
}

impl BillingInterval {
    fn price_id(self, prices: &PlanPrices) -> &str {
        match self {
            Self::Month => &prices.month,
            Self::Year => &prices.year,
        }
    }
}

/// The Prices of a paid plan; `None` for Free, which is not sold.
fn plan_prices(stripe: &StripeConfig, plan: Plan) -> Option<&PlanPrices> {
    match plan {
        Plan::Free => None,
        Plan::Nano => Some(&stripe.nano),
        Plan::Starter => Some(&stripe.starter),
        Plan::Pro => Some(&stripe.pro),
        Plan::Ultra => Some(&stripe.ultra),
        Plan::Max => Some(&stripe.max),
    }
}

/// The paid plan a subscription Price sells.
fn plan_of_price(stripe: &StripeConfig, price_id: &str) -> Option<Plan> {
    Plan::PAID.into_iter().find(|plan| {
        plan_prices(stripe, *plan)
            .is_some_and(|prices| prices.month == price_id || prices.year == price_id)
    })
}

/// The Price of a credit top-up of `cents`, when that amount is on sale.
fn credit_price(stripe: &StripeConfig, cents: i64) -> Option<&str> {
    CREDIT_TOP_UPS_CENTS
        .iter()
        .position(|amount| *amount == cents)
        .map(|index| stripe.credits[index].as_str())
}

#[derive(Serialize)]
struct RedirectUrl {
    url: String,
}

#[derive(Debug, Serialize)]
struct BillingStatus {
    plan: Plan,
    limits: Limits,
    /// The Stripe subscription status, also when it no longer grants a plan.
    status: Option<String>,
    cancel_at_period_end: bool,
    /// An admin set the plan: neither checkout nor the portal changes it.
    plan_set_by_admin: bool,
    executions_this_month: i32,
    extra_executions: i32,
    /// What the bot spent in credits this month.
    credits_spent_cents: i64,
    /// The most credits this bot may spend in a month; `None` sets no cap.
    monthly_credit_cap_cents: Option<i64>,
    approximate_guild_count: Option<i32>,
    #[serde(with = "time::serde::rfc3339::option")]
    gateway_grace_until: Option<OffsetDateTime>,
}

/// A plan as the catalog shows it.
#[derive(Debug, Serialize)]
struct PlanOffer {
    plan: Plan,
    limits: Limits,
}

async fn plans() -> Json<Vec<PlanOffer>> {
    Json(
        Plan::ALL
            .into_iter()
            .map(|plan| PlanOffer {
                plan,
                limits: plan.limits(),
            })
            .collect(),
    )
}

async fn status(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(bot_id): Path<Uuid>,
) -> Result<Json<BillingStatus>, ApiError> {
    load_status(&state.db, bot_id, user.id)
        .await?
        .map(Json)
        .ok_or(ApiError::NotFound)
}

/// Set or remove the most credits a bot may spend in a month. Runs already
/// bought this month stay usable when the new cap is below what they cost.
async fn set_credit_cap(
    State(state): State<AppState>,
    user: CurrentUser,
    Path(bot_id): Path<Uuid>,
    Json(body): Json<CreditCapRequest>,
) -> Result<Json<BillingStatus>, ApiError> {
    store_credit_cap(&state.db, bot_id, user.id, body.cap_cents).await?;
    load_status(&state.db, bot_id, user.id)
        .await?
        .map(Json)
        .ok_or(ApiError::NotFound)
}

async fn store_credit_cap(
    db: &PgPool,
    bot_id: Uuid,
    owner_id: Uuid,
    cap_cents: Option<i64>,
) -> Result<(), ApiError> {
    if cap_cents.is_some_and(|cap| {
        !(0..=MAX_CREDIT_CAP_CENTS).contains(&cap) || cap % CREDIT_BLOCK_CENTS != 0
    }) {
        return Err(ApiError::BadRequest(Bilingual::new(
            "the monthly credit cap goes from €0 to €1,000, in steps of €0.50",
            "le plafond mensuel de crédits va de 0 € à 1 000 €, par pas de 0,50 €",
        )));
    }
    let updated = sqlx::query!(
        "UPDATE bots SET monthly_credit_cap_cents = $3, updated_at = now()
         WHERE id = $1 AND owner_id = $2",
        bot_id,
        owner_id,
        cap_cents,
    )
    .execute(db)
    .await?
    .rows_affected();
    if updated == 0 {
        return Err(ApiError::NotFound);
    }
    Ok(())
}

/// Plan, subscription and usage this month of one of `owner_id`'s bots.
async fn load_status(
    db: &PgPool,
    bot_id: Uuid,
    owner_id: Uuid,
) -> Result<Option<BillingStatus>, sqlx::Error> {
    let row = sqlx::query!(
        r#"SELECT b.gateway_grace_until, b.approximate_guild_count, b.monthly_credit_cap_cents,
                  s.status AS "status?", p.plan AS "plan?",
                  EXISTS (
                    SELECT 1 FROM bot_plan_overrides o WHERE o.bot_id = b.id
                  ) AS "plan_set_by_admin!",
                  COALESCE(s.cancel_at_period_end, false) AS "cancel_at_period_end!",
                  COALESCE(u.executions, 0) AS "executions!",
                  COALESCE(u.extra_executions, 0) AS "extra_executions!",
                  COALESCE(u.credits_spent_cents, 0) AS "credits_spent_cents!"
           FROM bots b
           LEFT JOIN bot_plans p ON p.bot_id = b.id
           LEFT JOIN bot_subscriptions s ON s.bot_id = b.id
           LEFT JOIN bot_execution_usage u
             ON u.bot_id = b.id
            AND u.period_start = date_trunc('month', now() AT TIME ZONE 'UTC')::date
           WHERE b.id = $1 AND b.owner_id = $2"#,
        bot_id,
        owner_id,
    )
    .fetch_optional(db)
    .await?;
    Ok(row.map(|row| {
        let plan = row
            .plan
            .as_deref()
            .and_then(Plan::from_subscription)
            .unwrap_or(Plan::Free);
        BillingStatus {
            plan,
            limits: plan.limits(),
            status: row.status,
            cancel_at_period_end: row.cancel_at_period_end,
            plan_set_by_admin: row.plan_set_by_admin,
            executions_this_month: row.executions,
            extra_executions: row.extra_executions,
            credits_spent_cents: row.credits_spent_cents,
            monthly_credit_cap_cents: row.monthly_credit_cap_cents,
            approximate_guild_count: row.approximate_guild_count,
            gateway_grace_until: row.gateway_grace_until,
        }
    }))
}

/// Subscription statuses that grant the subscribed plan.
fn grants_plan(status: &str) -> bool {
    matches!(status, "active" | "trialing")
}

async fn checkout(
    State(state): State<AppState>,
    user: CurrentUser,
    Json(body): Json<CheckoutRequest>,
) -> Result<Json<RedirectUrl>, ApiError> {
    let stripe = stripe_config(&state)?;
    let (Some(prices), Some(plan_value)) = (
        plan_prices(stripe, body.plan),
        body.plan.subscription_value(),
    ) else {
        return Err(ApiError::BadRequest(Bilingual::new(
            "choose a paid plan: Free needs no checkout",
            "choisissez une offre payante : Free ne demande aucun paiement",
        )));
    };
    let bot_plan = BotPlan::load(&state.db, body.bot_id, Some(user.id))
        .await?
        .ok_or(ApiError::NotFound)?;
    if plan_set_by_admin(&state.db, body.bot_id).await? {
        return Err(ApiError::Conflict(Bilingual::new(
            "the Disblock team set this bot's plan: a subscription would not change it",
            "l'équipe Disblock a fixé l'offre de ce bot : un abonnement ne la changerait pas",
        )));
    }
    if bot_plan.plan != Plan::Free {
        return Err(ApiError::Conflict(Bilingual::new(
            format!(
                "this bot already has {}; change or cancel it from the billing portal",
                bot_plan.plan.name()
            ),
            format!(
                "ce bot a déjà {} ; changez ou résiliez l'offre depuis le portail de facturation",
                bot_plan.plan.name()
            ),
        )));
    }

    let referral_discount = stripe
        .referral_coupon_id
        .as_ref()
        .filter(|_| body.interval == BillingInterval::Month)
        .zip(
            referrals::eligible_for_referral_discount(&state.db, user.id)
                .await?
                .then_some(()),
        )
        .map(|(coupon_id, ())| coupon_id.clone());

    let bot_id = body.bot_id.to_string();
    let user_id = user.id.to_string();
    let success_url = format!(
        "{}/bots/{}/billing?billing=success&session_id={{CHECKOUT_SESSION_ID}}",
        state.config.public_url, bot_id
    );
    let cancel_url = format!(
        "{}/bots/{}/billing?billing=cancelled",
        state.config.public_url, bot_id
    );
    let session: StripeCheckoutSession = post_for_customer(
        &state,
        stripe,
        &user,
        "/checkout/sessions",
        |customer| {
            let mut fields = vec![
                ("mode", "subscription".to_owned()),
                ("customer", customer.to_owned()),
                ("client_reference_id", bot_id.clone()),
                (
                    "line_items[0][price]",
                    body.interval.price_id(prices).to_owned(),
                ),
                ("line_items[0][quantity]", "1".to_owned()),
                ("allow_promotion_codes", "true".to_owned()),
                ("success_url", success_url.clone()),
                ("cancel_url", cancel_url.clone()),
                ("metadata[bot_id]", bot_id.clone()),
                ("metadata[user_id]", user_id.clone()),
                ("metadata[plan]", plan_value.to_owned()),
                ("subscription_data[metadata][bot_id]", bot_id.clone()),
                ("subscription_data[metadata][user_id]", user_id.clone()),
                ("subscription_data[metadata][plan]", plan_value.to_owned()),
            ];
            if let Some(coupon) = &referral_discount {
                fields.push(("discounts[0][coupon]", coupon.clone()));
            }
            fields
        },
        // Stripe replays the first response for a key, errors included, for
        // 24 hours. The key names the customer, the bot and the Price, so
        // another plan, interval or reconfigured Price opens a new session,
        // and a time window bounds how long a refusal is replayed while still
        // folding a double click into one session.
        |customer| {
            Some(format!(
                "disblock-checkout-{customer}-{}-{price}-{window}",
                body.bot_id,
                price = body.interval.price_id(prices),
                window = OffsetDateTime::now_utc().unix_timestamp() / CHECKOUT_KEY_WINDOW_SECONDS,
            ))
        },
    )
    .await?;
    state.posthog.capture(
        "checkout_started",
        user.id,
        serde_json::json!({
            "bot_id": body.bot_id,
            "plan": plan_value,
            "interval": match body.interval {
                BillingInterval::Month => "month",
                BillingInterval::Year => "year",
            },
            "referral_discount": referral_discount.is_some(),
        }),
    );
    Ok(Json(RedirectUrl { url: session.url }))
}

/// Open a Checkout Session for a one-time credit top-up. The wallet is
/// credited by the signed `checkout.session.completed` webhook, never here.
async fn buy_credits(
    State(state): State<AppState>,
    user: CurrentUser,
    Json(body): Json<CreditsRequest>,
) -> Result<Json<RedirectUrl>, ApiError> {
    let stripe = stripe_config(&state)?;
    let price = credit_price(stripe, body.amount_cents).ok_or_else(|| {
        ApiError::BadRequest(Bilingual::new(
            "credits are sold in top-ups of €5, €10 or €20",
            "les crédits se vendent par recharges de 5 €, 10 € ou 20 €",
        ))
    })?;
    let session: StripeCheckoutSession = post_for_customer(
        &state,
        stripe,
        &user,
        "/checkout/sessions",
        |customer| {
            vec![
                ("mode", "payment".to_owned()),
                ("customer", customer.to_owned()),
                ("client_reference_id", user.id.to_string()),
                ("line_items[0][price]", price.to_owned()),
                ("line_items[0][quantity]", "1".to_owned()),
                (
                    "success_url",
                    format!(
                        "{}/account/billing?credits=success",
                        state.config.public_url
                    ),
                ),
                (
                    "cancel_url",
                    format!(
                        "{}/account/billing?credits=cancelled",
                        state.config.public_url
                    ),
                ),
                ("metadata[kind]", CREDITS_KIND.to_owned()),
                ("metadata[user_id]", user.id.to_string()),
                ("metadata[amount_cents]", body.amount_cents.to_string()),
            ]
        },
        // Every click is a new purchase: no idempotency key.
        |_| None,
    )
    .await?;
    state.posthog.capture(
        "credits_checkout_started",
        user.id,
        serde_json::json!({ "amount_cents": body.amount_cents }),
    );
    Ok(Json(RedirectUrl { url: session.url }))
}

/// `metadata.kind` of a credit top-up Checkout Session.
const CREDITS_KIND: &str = "credits";

/// The account's wallet, the top-ups on sale and every bot with its plan and
/// usage this month.
#[derive(Debug, Serialize)]
struct AccountBilling {
    #[serde(flatten)]
    wallet: Wallet,
    top_ups_cents: [i64; 3],
    block_executions: i32,
    block_cents: i64,
    bots: Vec<AccountBot>,
}

#[derive(Debug, Serialize)]
struct AccountBot {
    id: Uuid,
    name: String,
    plan: Plan,
    executions_this_month: i32,
    extra_executions: i32,
    monthly_executions: i32,
}

async fn account(
    State(state): State<AppState>,
    user: CurrentUser,
) -> Result<Json<AccountBilling>, ApiError> {
    Ok(Json(load_account(&state.db, user.id).await?))
}

async fn load_account(db: &PgPool, user_id: Uuid) -> Result<AccountBilling, sqlx::Error> {
    let wallet = credits::wallet(db, user_id).await?;
    let rows = sqlx::query!(
        r#"SELECT b.id, b.name, s.plan AS "plan?",
                  COALESCE(u.executions, 0) AS "executions!",
                  COALESCE(u.extra_executions, 0) AS "extra_executions!"
           FROM bots b
           LEFT JOIN bot_plans s ON s.bot_id = b.id
           LEFT JOIN bot_execution_usage u
             ON u.bot_id = b.id
            AND u.period_start = date_trunc('month', now() AT TIME ZONE 'UTC')::date
           WHERE b.owner_id = $1
           ORDER BY b.created_at"#,
        user_id,
    )
    .fetch_all(db)
    .await?;
    let bots = rows
        .into_iter()
        .map(|row| {
            let plan = row
                .plan
                .as_deref()
                .and_then(Plan::from_subscription)
                .unwrap_or(Plan::Free);
            AccountBot {
                id: row.id,
                name: row.name,
                plan,
                executions_this_month: row.executions,
                extra_executions: row.extra_executions,
                monthly_executions: plan.limits().monthly_executions,
            }
        })
        .collect();
    Ok(AccountBilling {
        wallet,
        top_ups_cents: CREDIT_TOP_UPS_CENTS,
        block_executions: CREDIT_BLOCK_EXECUTIONS,
        block_cents: CREDIT_BLOCK_CENTS,
        bots,
    })
}

async fn portal(
    State(state): State<AppState>,
    user: CurrentUser,
) -> Result<Json<RedirectUrl>, ApiError> {
    let stripe = stripe_config(&state)?;
    let customer = stored_customer(&state.db, user.id).await?.ok_or_else(|| {
        ApiError::BadRequest(Bilingual::new(
            "there is no subscription to manage yet",
            "il n'y a pas encore d'abonnement à gérer",
        ))
    })?;
    let session: StripePortalSession = stripe_post(
        &state,
        stripe,
        "/billing_portal/sessions",
        vec![
            ("customer", customer),
            ("return_url", format!("{}/", state.config.public_url)),
        ],
        None,
    )
    .await?;
    Ok(Json(RedirectUrl { url: session.url }))
}

async fn webhook(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<StatusCode, ApiError> {
    let stripe = state.config.stripe.as_ref().ok_or(ApiError::NotFound)?;
    let signature = headers
        .get("stripe-signature")
        .and_then(|value| value.to_str().ok())
        .ok_or_else(|| {
            ApiError::BadRequest(Bilingual::new(
                "invalid Stripe webhook signature",
                "signature du webhook Stripe non valide",
            ))
        })?;
    verify_webhook_signature(&stripe.webhook_secret, signature, &body).map_err(|()| {
        ApiError::BadRequest(Bilingual::new(
            "invalid Stripe webhook signature",
            "signature du webhook Stripe non valide",
        ))
    })?;
    let event: StripeEvent = serde_json::from_slice(&body).map_err(|_| {
        ApiError::BadRequest(Bilingual::new(
            "invalid Stripe webhook body",
            "corps du webhook Stripe non valide",
        ))
    })?;

    let mut transaction = state.db.begin().await?;
    let inserted = sqlx::query!(
        "INSERT INTO stripe_webhook_events (stripe_event_id) VALUES ($1) ON CONFLICT DO NOTHING",
        event.id,
    )
    .execute(&mut *transaction)
    .await?;
    if inserted.rows_affected() == 0 {
        transaction.commit().await?;
        return Ok(StatusCode::OK);
    }

    let Applied {
        bot_to_refresh,
        admitted_owner,
        referral_rewarded,
    } = apply_event(&mut transaction, stripe, &event).await?;
    transaction.commit().await?;

    // The cache has committed before we change a running program. Failure is
    // logged so Stripe does not repeatedly deliver an otherwise valid event.
    if let Some(bot_id) = bot_to_refresh
        && let Err(error) = state.runtime.refresh_program(bot_id).await
    {
        tracing::warn!(bot = %bot_id, %error, "could not refresh billing limits");
    }
    // Paying lets the owner in from the waiting list: their Free bots start too.
    if let Some(owner_id) = admitted_owner {
        state.runtime.start_bots_of(owner_id).await;
    }
    if let Some((reward_id, referrer_id, reward_cents)) = referral_rewarded {
        state.posthog.capture(
            "referral_rewarded",
            referrer_id,
            serde_json::json!({
                "reward_id": reward_id,
                "reward_cents": reward_cents,
                "stripe_event_id": event.id,
            }),
        );
    }
    Ok(StatusCode::OK)
}

/// What a webhook event changed, for the runtime to catch up with.
#[derive(Debug, Default, PartialEq, Eq)]
struct Applied {
    /// A bot whose plan may have changed.
    bot_to_refresh: Option<Uuid>,
    /// An account let in from the waiting list by paying.
    admitted_owner: Option<Uuid>,
    /// `(reward_id, referrer_id, reward_cents)` settled by this subscription.
    referral_rewarded: Option<(Uuid, Uuid, i64)>,
}

async fn apply_event(
    transaction: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    stripe: &StripeConfig,
    event: &StripeEvent,
) -> Result<Applied, ApiError> {
    match event.kind.as_str() {
        "customer.subscription.created"
        | "customer.subscription.updated"
        | "customer.subscription.deleted" => {
            let Some(subscription_outcome) =
                upsert_subscription(transaction, stripe, event).await?
            else {
                return Ok(Applied::default());
            };
            let referral_rewarded = if grants_plan(&subscription_outcome.status) {
                referrals::mark_discount_applied(transaction, subscription_outcome.owner_id)
                    .await?;
                if subscription_outcome.plan >= referrals::FIRST_REWARDED_PLAN {
                    referrals::settle_subscription(
                        transaction,
                        subscription_outcome.owner_id,
                        &subscription_outcome.customer_id,
                        &event.id,
                    )
                    .await?
                } else {
                    None
                }
            } else {
                None
            };
            Ok(Applied {
                bot_to_refresh: Some(subscription_outcome.bot_id),
                admitted_owner: guards::admit_paying_owner(
                    transaction,
                    subscription_outcome.bot_id,
                )
                .await?,
                referral_rewarded,
            })
        }
        "checkout.session.completed" | "checkout.session.async_payment_succeeded" => {
            complete_checkout(transaction, event).await?;
            Ok(Applied::default())
        }
        _ => Ok(Applied::default()),
    }
}

fn stripe_config(state: &AppState) -> Result<&StripeConfig, ApiError> {
    state
        .config
        .stripe
        .as_ref()
        .ok_or(ApiError::BillingUnavailable)
}

/// Make a Stripe request on behalf of the user's Customer, built by `form`
/// and keyed by `idempotency_key` for that Customer's ID.
///
/// When Stripe no longer knows the stored Customer (deleted from the
/// dashboard, or created with another account's secret key), a new one
/// replaces it and the request runs once more.
async fn post_for_customer<T: DeserializeOwned>(
    state: &AppState,
    stripe: &StripeConfig,
    user: &CurrentUser,
    path: &str,
    form: impl Fn(&str) -> Vec<(&'static str, String)>,
    idempotency_key: impl Fn(&str) -> Option<String>,
) -> Result<T, ApiError> {
    let customer = match stored_customer(&state.db, user.id).await? {
        Some(customer) => customer,
        None => create_customer(state, stripe, user, None).await?,
    };
    match stripe_post(
        state,
        stripe,
        path,
        form(&customer),
        idempotency_key(&customer),
    )
    .await
    {
        Err(failure) if failure.is_missing("customer") => {
            tracing::warn!(
                user = %user.id,
                %customer,
                "Stripe does not know the stored customer: replacing it"
            );
            let customer = create_customer(state, stripe, user, Some(&customer)).await?;
            Ok(stripe_post(
                state,
                stripe,
                path,
                form(&customer),
                idempotency_key(&customer),
            )
            .await?)
        }
        result => Ok(result?),
    }
}

async fn stored_customer(db: &PgPool, user_id: Uuid) -> Result<Option<String>, sqlx::Error> {
    sqlx::query_scalar!(
        "SELECT stripe_customer_id FROM stripe_customers WHERE user_id = $1",
        user_id,
    )
    .fetch_optional(db)
    .await
}

/// Remember `customer_id` as the Stripe Customer of `user_id`.
async fn store_customer(
    executor: impl PgExecutor<'_>,
    user_id: Uuid,
    customer_id: &str,
) -> Result<(), sqlx::Error> {
    sqlx::query!(
        "INSERT INTO stripe_customers (user_id, stripe_customer_id)
         VALUES ($1, $2)
         ON CONFLICT (user_id) DO UPDATE SET stripe_customer_id = EXCLUDED.stripe_customer_id,
             updated_at = now()",
        user_id,
        customer_id,
    )
    .execute(executor)
    .await?;
    Ok(())
}

/// Create the user's Stripe Customer and store it, in place of `replacing`
/// when Stripe no longer knows that one.
async fn create_customer(
    state: &AppState,
    stripe: &StripeConfig,
    user: &CurrentUser,
    replacing: Option<&str>,
) -> Result<String, ApiError> {
    // A deterministic idempotency key prevents parallel browser requests from
    // creating two Stripe Customers for the same Disblock account. A
    // replacement gets its own key: Stripe would otherwise replay the
    // Customer it no longer knows.
    let idempotency_key = match replacing {
        Some(lost) => format!("disblock-customer-{}-replacing-{lost}", user.id),
        None => format!("disblock-customer-{}", user.id),
    };
    let customer: StripeCustomer = stripe_post(
        state,
        stripe,
        "/customers",
        vec![
            ("metadata[disblock_user_id]", user.id.to_string()),
            (
                "description",
                format!("Disblock account {}", user.discord_id),
            ),
        ],
        Some(idempotency_key),
    )
    .await?;
    store_customer(&state.db, user.id, &customer.id).await?;
    Ok(customer.id)
}

async fn stripe_post<T: DeserializeOwned>(
    state: &AppState,
    stripe: &StripeConfig,
    path: &str,
    form: Vec<(&str, String)>,
    idempotency_key: Option<String>,
) -> Result<T, StripeFailure> {
    let mut request = state
        .http
        .post(format!("{STRIPE_API}{path}"))
        .basic_auth(&stripe.secret_key, Some(""))
        .header("Stripe-Version", STRIPE_API_VERSION)
        .form(&form);
    if let Some(idempotency_key) = idempotency_key {
        request = request.header("Idempotency-Key", idempotency_key);
    }
    let response = request
        .send()
        .await
        .map_err(|error| StripeFailure::unanswered(error.to_string()))?;
    if !response.status().is_success() {
        return Err(StripeFailure::read(response, &format!("POST {path}")).await);
    }
    response
        .json()
        .await
        .map_err(|error| StripeFailure::unanswered(format!("invalid Stripe response: {error}")))
}

/// A Stripe request that failed, with Stripe's own reason when it gave one.
struct StripeFailure {
    /// For the server logs only: a bare status hides a misconfigured Price or
    /// a mismatched idempotency key.
    summary: String,
    error: Option<StripeError>,
}

impl StripeFailure {
    fn unanswered(summary: String) -> Self {
        Self {
            summary,
            error: None,
        }
    }

    async fn read(response: reqwest::Response, action: &str) -> Self {
        let status = response.status();
        let error = response
            .json::<StripeErrorBody>()
            .await
            .ok()
            .map(|body| body.error);
        let reason = error
            .as_ref()
            .map_or_else(|| "no error details".to_owned(), ToString::to_string);
        Self {
            summary: format!("Stripe returned HTTP {status} on {action}: {reason}"),
            error,
        }
    }

    /// Whether Stripe refused the request because the object named by
    /// `param` does not exist in this account.
    fn is_missing(&self, param: &str) -> bool {
        self.error.as_ref().is_some_and(|error| {
            error.code.as_deref() == Some("resource_missing")
                && error.param.as_deref() == Some(param)
        })
    }
}

impl From<StripeFailure> for ApiError {
    fn from(failure: StripeFailure) -> Self {
        Self::BillingProvider(failure.summary)
    }
}

#[derive(Deserialize)]
struct StripeErrorBody {
    error: StripeError,
}

/// The `error` object of a Stripe API error response.
#[derive(Deserialize)]
struct StripeError {
    #[serde(rename = "type")]
    kind: Option<String>,
    code: Option<String>,
    param: Option<String>,
    message: Option<String>,
}

impl std::fmt::Display for StripeError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(self.kind.as_deref().unwrap_or("unknown_error"))?;
        if let Some(code) = &self.code {
            write!(f, "/{code}")?;
        }
        if let Some(param) = &self.param {
            write!(f, " (param {param})")?;
        }
        if let Some(message) = &self.message {
            write!(f, ": {message}")?;
        }
        Ok(())
    }
}

#[derive(Deserialize)]
struct StripeCheckoutSession {
    url: String,
}

#[derive(Deserialize)]
struct StripePortalSession {
    url: String,
}

#[derive(Deserialize)]
struct StripeCustomer {
    id: String,
}

#[derive(Deserialize)]
struct StripeEvent {
    id: String,
    #[serde(rename = "type")]
    kind: String,
    created: i64,
    data: StripeEventData,
}

#[derive(Deserialize)]
struct StripeEventData {
    object: serde_json::Value,
}

#[derive(Deserialize)]
struct StripeSubscription {
    id: String,
    customer: String,
    status: String,
    #[serde(default)]
    metadata: HashMap<String, String>,
    #[serde(default)]
    cancel_at_period_end: bool,
    /// When a scheduled cancellation takes effect.
    cancel_at: Option<i64>,
    #[serde(default)]
    items: StripeSubscriptionItems,
}

impl StripeSubscription {
    /// Whether the subscription still runs but will end on its own. The
    /// customer portal schedules a cancellation with `cancel_at` alone on
    /// subscriptions in flexible billing mode, `cancel_at_period_end` on others.
    fn cancellation_scheduled(&self) -> bool {
        self.status != "canceled" && (self.cancel_at_period_end || self.cancel_at.is_some())
    }
}

#[derive(Default, Deserialize)]
struct StripeSubscriptionItems {
    #[serde(default)]
    data: Vec<StripeSubscriptionItem>,
}

#[derive(Deserialize)]
struct StripeSubscriptionItem {
    current_period_end: Option<i64>,
    price: Option<StripePrice>,
}

#[derive(Deserialize)]
struct StripePrice {
    id: String,
}

#[derive(Deserialize)]
struct StripeCheckoutCompleted {
    id: String,
    customer: Option<String>,
    /// `paid` once the money is collected; delayed methods report it later
    /// in `checkout.session.async_payment_succeeded`.
    payment_status: Option<String>,
    #[serde(default)]
    metadata: HashMap<String, String>,
}

/// The plan a subscription sells: from its Price, which the customer portal
/// changes on an upgrade or downgrade, else from the metadata set at checkout.
fn subscription_plan(stripe: &StripeConfig, subscription: &StripeSubscription) -> Option<Plan> {
    subscription
        .items
        .data
        .iter()
        .filter_map(|item| item.price.as_ref())
        .find_map(|price| plan_of_price(stripe, &price.id))
        .or_else(|| {
            subscription
                .metadata
                .get("plan")
                .and_then(|plan| Plan::from_subscription(plan))
        })
}

struct UpsertedSubscription {
    bot_id: Uuid,
    owner_id: Uuid,
    customer_id: String,
    status: String,
    plan: Plan,
}

async fn upsert_subscription(
    transaction: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    stripe: &StripeConfig,
    event: &StripeEvent,
) -> Result<Option<UpsertedSubscription>, ApiError> {
    let subscription: StripeSubscription = serde_json::from_value(event.data.object.clone())
        .map_err(|_| {
            ApiError::BadRequest(Bilingual::new(
                "invalid Stripe subscription webhook",
                "webhook d'abonnement Stripe non valide",
            ))
        })?;
    let Some(bot_id) = subscription
        .metadata
        .get("bot_id")
        .and_then(|id| Uuid::parse_str(id).ok())
    else {
        return Ok(None);
    };
    let owner_id = sqlx::query_scalar!("SELECT owner_id FROM bots WHERE id = $1", bot_id)
        .fetch_optional(&mut **transaction)
        .await?;
    let Some(owner_id) = owner_id else {
        return Ok(None);
    };
    let created_at = OffsetDateTime::from_unix_timestamp(event.created).map_err(|_| {
        ApiError::BadRequest(Bilingual::new(
            "invalid Stripe event timestamp",
            "horodatage de l'événement Stripe non valide",
        ))
    })?;
    let period_end = subscription
        .items
        .data
        .iter()
        .filter_map(|item| item.current_period_end)
        .filter_map(|seconds| OffsetDateTime::from_unix_timestamp(seconds).ok())
        .max();
    let plan = subscription_plan(stripe, &subscription).unwrap_or_else(|| {
        // A Price missing from the configuration: the customer paid, so the
        // bot gets a plan with every feature until the configuration is fixed.
        tracing::warn!(
            subscription = %subscription.id,
            "subscription sells no configured Price; recording it as Pro"
        );
        Plan::Pro
    });
    let plan_value = plan.subscription_value().unwrap_or("pro");

    store_customer(&mut **transaction, owner_id, &subscription.customer).await?;
    sqlx::query!(
        "INSERT INTO bot_subscriptions
             (bot_id, stripe_subscription_id, stripe_customer_id, status, current_period_end,
              cancel_at_period_end, source_event_created_at, plan)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (bot_id) DO UPDATE SET
             stripe_subscription_id = EXCLUDED.stripe_subscription_id,
             stripe_customer_id = EXCLUDED.stripe_customer_id,
             status = EXCLUDED.status,
             plan = EXCLUDED.plan,
             current_period_end = EXCLUDED.current_period_end,
             cancel_at_period_end = EXCLUDED.cancel_at_period_end,
             source_event_created_at = EXCLUDED.source_event_created_at,
             updated_at = now()
         WHERE bot_subscriptions.source_event_created_at <= EXCLUDED.source_event_created_at",
        bot_id,
        subscription.id,
        subscription.customer,
        subscription.status,
        period_end,
        subscription.cancellation_scheduled(),
        created_at,
        plan_value,
    )
    .execute(&mut **transaction)
    .await?;
    Ok(Some(UpsertedSubscription {
        bot_id,
        owner_id,
        customer_id: subscription.customer,
        status: subscription.status,
        plan,
    }))
}

/// A completed Checkout Session: credit a paid top-up, or remember the
/// customer of a subscription checkout.
async fn complete_checkout(
    transaction: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    event: &StripeEvent,
) -> Result<(), ApiError> {
    let checkout: StripeCheckoutCompleted = serde_json::from_value(event.data.object.clone())
        .map_err(|_| {
            ApiError::BadRequest(Bilingual::new(
                "invalid Stripe checkout webhook",
                "webhook de paiement Stripe non valide",
            ))
        })?;
    if checkout.metadata.get("kind").map(String::as_str) == Some(CREDITS_KIND) {
        return credit_top_up(transaction, &checkout).await;
    }
    let Some(bot_id) = checkout
        .metadata
        .get("bot_id")
        .and_then(|id| Uuid::parse_str(id).ok())
    else {
        return Ok(());
    };
    let Some(customer) = checkout.customer else {
        return Ok(());
    };
    let owner_id = sqlx::query_scalar!("SELECT owner_id FROM bots WHERE id = $1", bot_id)
        .fetch_optional(&mut **transaction)
        .await?;
    let Some(owner_id) = owner_id else {
        return Ok(());
    };
    store_customer(&mut **transaction, owner_id, &customer).await?;
    Ok(())
}

/// Credit a paid top-up to the wallet of the account that bought it.
async fn credit_top_up(
    transaction: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    checkout: &StripeCheckoutCompleted,
) -> Result<(), ApiError> {
    if checkout.payment_status.as_deref() != Some("paid") {
        return Ok(());
    }
    let user_id = checkout
        .metadata
        .get("user_id")
        .and_then(|id| Uuid::parse_str(id).ok());
    let cents = checkout
        .metadata
        .get("amount_cents")
        .and_then(|cents| cents.parse::<i64>().ok())
        .filter(|cents| CREDIT_TOP_UPS_CENTS.contains(cents));
    let (Some(user_id), Some(cents)) = (user_id, cents) else {
        tracing::warn!(session = %checkout.id, "credit top-up without a valid account or amount");
        return Ok(());
    };
    let exists = sqlx::query_scalar!(
        r#"SELECT EXISTS(SELECT 1 FROM users WHERE id = $1) AS "exists!""#,
        user_id
    )
    .fetch_one(&mut **transaction)
    .await?;
    if exists {
        credits::top_up(transaction, user_id, cents, &checkout.id).await?;
    }
    Ok(())
}

fn verify_webhook_signature(secret: &str, signature: &str, body: &[u8]) -> Result<(), ()> {
    let mut timestamp = None;
    let mut signatures = Vec::new();
    for part in signature.split(',') {
        let Some((key, value)) = part.split_once('=') else {
            continue;
        };
        match key {
            "t" => timestamp = value.parse::<i64>().ok(),
            "v1" => signatures.push(value),
            _ => {}
        }
    }
    let timestamp = timestamp.ok_or(())?;
    if (OffsetDateTime::now_utc().unix_timestamp() - timestamp).abs() > WEBHOOK_TOLERANCE_SECONDS {
        return Err(());
    }
    let mut signed_payload = timestamp.to_string().into_bytes();
    signed_payload.push(b'.');
    signed_payload.extend_from_slice(body);
    let key = hmac::Key::new(hmac::HMAC_SHA256, secret.as_bytes());
    signatures
        .into_iter()
        .any(|candidate| {
            let Ok(candidate) = hex::decode(candidate) else {
                return false;
            };
            hmac::verify(&key, &signed_payload, &candidate).is_ok()
        })
        .then_some(())
        .ok_or(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn refusal(body: &str) -> StripeFailure {
        let error = serde_json::from_str::<StripeErrorBody>(body)
            .expect("Stripe error")
            .error;
        StripeFailure {
            summary: error.to_string(),
            error: Some(error),
        }
    }

    #[test]
    fn recognises_a_customer_stripe_does_not_know() {
        let failure = refusal(
            r#"{"error":{"type":"invalid_request_error","code":"resource_missing",
                "param":"customer","message":"No such customer: 'cus_123'"}}"#,
        );
        assert!(failure.is_missing("customer"));
        assert!(!failure.is_missing("line_items[0][price]"));
        assert_eq!(
            failure.summary,
            "invalid_request_error/resource_missing (param customer): No such customer: 'cus_123'"
        );
    }

    #[test]
    fn a_missing_price_is_not_a_missing_customer() {
        let failure = refusal(
            r#"{"error":{"type":"invalid_request_error","code":"resource_missing",
                "param":"line_items[0][price]","message":"No such price: 'price_123'"}}"#,
        );
        assert!(!failure.is_missing("customer"));
        assert!(!StripeFailure::unanswered("timeout".to_owned()).is_missing("customer"));
    }

    #[test]
    fn accepts_a_valid_stripe_signature() {
        let timestamp = OffsetDateTime::now_utc().unix_timestamp();
        let body = br#"{"id":"evt_test"}"#;
        let mut payload = format!("{timestamp}.").into_bytes();
        payload.extend_from_slice(body);
        let key = hmac::Key::new(hmac::HMAC_SHA256, b"whsec_test");
        let signature = format!(
            "t={timestamp},v1={}",
            hex::encode(hmac::sign(&key, &payload))
        );
        assert!(verify_webhook_signature("whsec_test", &signature, body).is_ok());
    }

    #[test]
    fn rejects_an_invalid_stripe_signature() {
        let timestamp = OffsetDateTime::now_utc().unix_timestamp();
        assert!(
            verify_webhook_signature("whsec_test", &format!("t={timestamp},v1=00"), b"{}").is_err()
        );
    }
}

#[cfg(test)]
mod pricing_tests {
    use super::*;
    use crate::config::PlanPrices;

    pub(super) fn stripe() -> StripeConfig {
        let prices = |plan: &str| PlanPrices {
            month: format!("price_{plan}_month"),
            year: format!("price_{plan}_year"),
        };
        StripeConfig {
            secret_key: "sk".to_owned(),
            webhook_secret: "whsec".to_owned(),
            nano: prices("nano"),
            starter: prices("starter"),
            pro: prices("pro"),
            ultra: prices("ultra"),
            max: prices("max"),
            credits: [
                "price_credits_5".to_owned(),
                "price_credits_10".to_owned(),
                "price_credits_20".to_owned(),
            ],
            referral_coupon_id: None,
        }
    }

    #[test]
    fn picks_the_price_of_the_chosen_plan_and_interval() {
        let stripe = stripe();
        let parse = |json: &str| serde_json::from_str::<CheckoutRequest>(json).expect("valid");
        let bot = r#""bot_id":"00000000-0000-4000-8000-000000000001""#;

        let monthly = parse(&format!(r#"{{{bot},"plan":"ultra"}}"#));
        let prices = plan_prices(&stripe, monthly.plan).expect("paid");
        assert_eq!(monthly.interval.price_id(prices), "price_ultra_month");
        let yearly = parse(&format!(r#"{{{bot},"plan":"max","interval":"year"}}"#));
        let prices = plan_prices(&stripe, yearly.plan).expect("paid");
        assert_eq!(yearly.interval.price_id(prices), "price_max_year");

        assert!(plan_prices(&stripe, Plan::Free).is_none());
        assert!(
            serde_json::from_str::<CheckoutRequest>(&format!(r#"{{{bot},"plan":"gold"}}"#))
                .is_err()
        );
        assert!(
            serde_json::from_str::<CheckoutRequest>(&format!(
                r#"{{{bot},"plan":"pro","interval":"week"}}"#
            ))
            .is_err()
        );
    }

    #[test]
    fn maps_prices_back_to_plans_and_top_ups() {
        let stripe = stripe();
        for plan in Plan::PAID {
            let prices = plan_prices(&stripe, plan).expect("paid");
            assert_eq!(plan_of_price(&stripe, &prices.month), Some(plan));
            assert_eq!(plan_of_price(&stripe, &prices.year), Some(plan));
        }
        assert_eq!(plan_of_price(&stripe, "price_credits_5"), None);

        assert_eq!(credit_price(&stripe, 500), Some("price_credits_5"));
        assert_eq!(credit_price(&stripe, 2_000), Some("price_credits_20"));
        assert_eq!(credit_price(&stripe, 700), None);
    }

    #[test]
    fn reads_the_plan_from_the_price_then_the_metadata() {
        let stripe = stripe();
        let subscription = |json: serde_json::Value| -> StripeSubscription {
            serde_json::from_value(json).expect("subscription")
        };
        let base = serde_json::json!({
            "id": "sub_1", "customer": "cus_1", "status": "active",
            "metadata": { "plan": "pro" },
        });

        let mut upgraded = base.clone();
        upgraded["items"] =
            serde_json::json!({ "data": [{ "price": { "id": "price_ultra_year" } }] });
        assert_eq!(
            subscription_plan(&stripe, &subscription(upgraded)),
            Some(Plan::Ultra)
        );

        let mut unknown_price = base.clone();
        unknown_price["items"] =
            serde_json::json!({ "data": [{ "price": { "id": "price_other" } }] });
        assert_eq!(
            subscription_plan(&stripe, &subscription(unknown_price)),
            Some(Plan::Pro)
        );

        let mut bare = base;
        bare["metadata"] = serde_json::json!({});
        assert_eq!(subscription_plan(&stripe, &subscription(bare)), None);
    }
}

#[cfg(test)]
mod status_tests {
    use super::*;

    async fn bot(db: &PgPool) -> (Uuid, Uuid) {
        let (owner, bot) = (Uuid::new_v4(), Uuid::new_v4());
        sqlx::query!(
            "INSERT INTO users (id, discord_id, username) VALUES ($1, '1', 'owner')",
            owner
        )
        .execute(db)
        .await
        .expect("user");
        sqlx::query!(
            "INSERT INTO bots (id, owner_id, application_id, name)
             VALUES ($1, $2, '2', 'bot')",
            bot,
            owner
        )
        .execute(db)
        .await
        .expect("bot");
        (owner, bot)
    }

    fn event(kind: &str, object: serde_json::Value) -> StripeEvent {
        serde_json::from_value(serde_json::json!({
            "id": format!("evt_{}", Uuid::new_v4()),
            "type": kind,
            "created": OffsetDateTime::now_utc().unix_timestamp(),
            "data": { "object": object },
        }))
        .expect("event")
    }

    fn top_up_session(user: Uuid, payment_status: &str) -> serde_json::Value {
        serde_json::json!({
            "id": "cs_top_up",
            "customer": "cus_1",
            "payment_status": payment_status,
            "metadata": { "kind": "credits", "user_id": user.to_string(), "amount_cents": "1000" },
        })
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn a_paid_top_up_fills_the_wallet_once(db: PgPool) {
        let (owner, _) = bot(&db).await;
        let mut transaction = db.begin().await.expect("transaction");
        // A delayed payment: the session completes before the money arrives.
        let pending = event(
            "checkout.session.completed",
            top_up_session(owner, "unpaid"),
        );
        complete_checkout(&mut transaction, &pending)
            .await
            .expect("pending");
        let paid = event(
            "checkout.session.async_payment_succeeded",
            top_up_session(owner, "paid"),
        );
        complete_checkout(&mut transaction, &paid)
            .await
            .expect("paid");
        complete_checkout(&mut transaction, &paid)
            .await
            .expect("redelivered");
        transaction.commit().await.expect("commit");

        let account = load_account(&db, owner).await.expect("account");
        assert_eq!(account.wallet.balance_cents, 1_000);
        assert_eq!(account.wallet.ledger.len(), 1);
        assert_eq!(account.top_ups_cents, [500, 1_000, 2_000]);
        assert_eq!(account.bots.len(), 1);
        assert_eq!(account.bots[0].plan, Plan::Free);
        assert_eq!(account.bots[0].monthly_executions, 1_000);
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn the_owner_sets_and_removes_the_credit_cap(db: PgPool) {
        let (owner, bot) = bot(&db).await;
        sqlx::query!(
            "INSERT INTO bot_execution_usage
                 (bot_id, period_start, executions, extra_executions, credits_spent_cents)
             VALUES ($1, date_trunc('month', now() AT TIME ZONE 'UTC')::date, 2500, 2000, 100)",
            bot,
        )
        .execute(&db)
        .await
        .expect("usage");
        for cap in [Some(0), Some(MAX_CREDIT_CAP_CENTS), Some(250), None] {
            store_credit_cap(&db, bot, owner, cap).await.expect("set");
            let status = load_status(&db, bot, owner)
                .await
                .expect("query")
                .expect("owned");
            assert_eq!(status.monthly_credit_cap_cents, cap);
            assert_eq!(status.credits_spent_cents, 100);
        }
        for cap in [-50, 75, MAX_CREDIT_CAP_CENTS + CREDIT_BLOCK_CENTS] {
            assert!(matches!(
                store_credit_cap(&db, bot, owner, Some(cap)).await,
                Err(ApiError::BadRequest(_))
            ));
        }
        assert!(matches!(
            store_credit_cap(&db, bot, Uuid::new_v4(), Some(100)).await,
            Err(ApiError::NotFound)
        ));
    }

    #[test]
    fn removing_the_cap_must_be_explicit() {
        let parse = |json: &str| serde_json::from_str::<CreditCapRequest>(json);
        assert_eq!(
            parse(r#"{"cap_cents":null}"#).expect("null").cap_cents,
            None
        );
        assert_eq!(
            parse(r#"{"cap_cents":500}"#).expect("cap").cap_cents,
            Some(500)
        );
        assert!(parse("{}").is_err());
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn a_subscription_webhook_records_its_plan(db: PgPool) {
        let (owner, bot) = bot(&db).await;
        let stripe = super::pricing_tests::stripe();
        let subscription = |price: &str| {
            serde_json::json!({
                "id": "sub_1", "customer": "cus_1", "status": "active",
                "metadata": { "bot_id": bot.to_string(), "plan": "pro" },
                "items": { "data": [{ "current_period_end": 1_900_000_000, "price": { "id": price } }] },
            })
        };
        for (price, plan) in [
            ("price_nano_month", Plan::Nano),
            ("price_starter_year", Plan::Starter),
            ("price_pro_month", Plan::Pro),
            ("price_max_year", Plan::Max),
        ] {
            let mut transaction = db.begin().await.expect("transaction");
            let refreshed = upsert_subscription(
                &mut transaction,
                &stripe,
                &event("customer.subscription.updated", subscription(price)),
            )
            .await
            .expect("upsert");
            transaction.commit().await.expect("commit");
            assert_eq!(refreshed.map(|outcome| outcome.bot_id), Some(bot));
            let status = load_status(&db, bot, owner)
                .await
                .expect("query")
                .expect("owned");
            assert_eq!(status.plan, plan);
        }
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn a_scheduled_cancellation_shows_until_it_is_undone_or_done(db: PgPool) {
        let (owner, bot) = bot(&db).await;
        let stripe = super::pricing_tests::stripe();
        let ends_at = 1_900_000_000;
        for (kind, status, at_period_end, cancel_at, plan, scheduled) in [
            // The portal, in flexible then in classic billing mode.
            (
                "updated",
                "active",
                false,
                Some(ends_at),
                Plan::Starter,
                true,
            ),
            ("updated", "active", false, None, Plan::Starter, false),
            (
                "updated",
                "active",
                true,
                Some(ends_at),
                Plan::Starter,
                true,
            ),
            // Stripe keeps the date on the subscription that ended.
            (
                "deleted",
                "canceled",
                false,
                Some(ends_at),
                Plan::Free,
                false,
            ),
        ] {
            let subscription = serde_json::json!({
                "id": "sub_1", "customer": "cus_1", "status": status,
                "cancel_at_period_end": at_period_end, "cancel_at": cancel_at,
                "metadata": { "bot_id": bot.to_string() },
                "items": { "data": [{ "current_period_end": ends_at, "price": { "id": "price_starter_month" } }] },
            });
            let mut transaction = db.begin().await.expect("transaction");
            super::apply_event(
                &mut transaction,
                &stripe,
                &event(&format!("customer.subscription.{kind}"), subscription),
            )
            .await
            .expect("apply");
            transaction.commit().await.expect("commit");
            let billing = load_status(&db, bot, owner)
                .await
                .expect("query")
                .expect("owned");
            assert_eq!(billing.plan, plan, "{kind} {status}");
            assert_eq!(
                billing.cancel_at_period_end, scheduled,
                "{kind} {status} {at_period_end} {cancel_at:?}"
            );
        }
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn a_referral_is_rewarded_from_pro(db: PgPool) {
        let (owner, bot) = bot(&db).await;
        let referrer = Uuid::new_v4();
        sqlx::query!(
            "INSERT INTO users (id, discord_id, username) VALUES ($1, '3', 'referrer')",
            referrer
        )
        .execute(&db)
        .await
        .expect("referrer");
        sqlx::query!(
            "INSERT INTO referral_rewards (id, referrer_id, referred_id, status, reward_cents)
             VALUES ($1, $2, $3, 'pending', 500)",
            Uuid::new_v4(),
            referrer,
            owner,
        )
        .execute(&db)
        .await
        .expect("referral");
        let stripe = super::pricing_tests::stripe();
        for (price, rewarded) in [
            ("price_nano_year", None),
            ("price_starter_month", None),
            // The portal upgrades the same subscription later.
            ("price_pro_month", Some((referrer, 500))),
        ] {
            let subscription = serde_json::json!({
                "id": "sub_1", "customer": "cus_1", "status": "active",
                "metadata": { "bot_id": bot.to_string() },
                "items": { "data": [{ "current_period_end": 1_900_000_000, "price": { "id": price } }] },
            });
            let mut transaction = db.begin().await.expect("transaction");
            let applied = super::apply_event(
                &mut transaction,
                &stripe,
                &event("customer.subscription.updated", subscription),
            )
            .await
            .expect("apply");
            transaction.commit().await.expect("commit");
            assert_eq!(
                applied
                    .referral_rewarded
                    .map(|(_, referrer, cents)| (referrer, cents)),
                rewarded,
                "{price}"
            );
        }
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn paying_lets_the_owner_in_from_the_waiting_list(db: PgPool) {
        let (owner, bot) = bot(&db).await;
        sqlx::query!("UPDATE users SET admitted_at = NULL WHERE id = $1", owner)
            .execute(&db)
            .await
            .expect("waiting");
        let stripe = super::pricing_tests::stripe();
        let subscription = serde_json::json!({
            "id": "sub_1", "customer": "cus_1", "status": "active",
            "metadata": { "bot_id": bot.to_string(), "plan": "pro" },
            "items": { "data": [{ "current_period_end": 1_900_000_000, "price": { "id": "price_pro_month" } }] },
        });
        let mut transaction = db.begin().await.expect("transaction");
        let applied = super::apply_event(
            &mut transaction,
            &stripe,
            &event("customer.subscription.created", subscription),
        )
        .await
        .expect("apply");
        transaction.commit().await.expect("commit");
        assert_eq!(
            applied,
            super::Applied {
                bot_to_refresh: Some(bot),
                admitted_owner: Some(owner),
                referral_rewarded: None,
            }
        );
        assert_eq!(
            disblock_core::guards::waitlist_position(&db, owner)
                .await
                .expect("position"),
            None
        );
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn reports_free_and_pro_bots(db: PgPool) {
        let (owner, bot) = bot(&db).await;

        let free = load_status(&db, bot, owner)
            .await
            .expect("query")
            .expect("owned");
        assert_eq!(free.plan, Plan::Free);
        assert_eq!(free.limits, Plan::Free.limits());
        assert_eq!(free.status, None);
        assert!(!free.cancel_at_period_end);

        sqlx::query!("INSERT INTO bot_subscriptions
               (bot_id, stripe_subscription_id, stripe_customer_id, status, cancel_at_period_end, source_event_created_at)
             VALUES ($1, 'sub_1', 'cus_1', 'active', true, now())", bot)
        .execute(&db)
        .await
        .expect("subscription");
        let pro = load_status(&db, bot, owner)
            .await
            .expect("query")
            .expect("owned");
        assert_eq!(pro.plan, Plan::Pro);
        assert!(pro.cancel_at_period_end);

        sqlx::query!(
            "UPDATE bot_subscriptions SET plan = 'ultra', status = 'past_due' WHERE bot_id = $1",
            bot
        )
        .execute(&db)
        .await
        .expect("past due");
        let past_due = load_status(&db, bot, owner)
            .await
            .expect("query")
            .expect("owned");
        assert_eq!(past_due.plan, Plan::Free);
        assert_eq!(past_due.status.as_deref(), Some("past_due"));
        assert!(!past_due.plan_set_by_admin);

        sqlx::query!(
            "INSERT INTO bot_plan_overrides (bot_id, plan, note) VALUES ($1, 'max', 'Support')",
            bot,
        )
        .execute(&db)
        .await
        .expect("override");
        let given = load_status(&db, bot, owner)
            .await
            .expect("query")
            .expect("owned");
        assert_eq!(given.plan, Plan::Max);
        assert!(given.plan_set_by_admin);
        assert_eq!(given.status.as_deref(), Some("past_due"));

        assert!(
            load_status(&db, bot, Uuid::new_v4())
                .await
                .expect("query")
                .is_none()
        );
    }
}
