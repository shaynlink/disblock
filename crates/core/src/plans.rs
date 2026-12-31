//! The plans Disblock sells and every limit they set. Amounts live here only
//! (section 3 of `docs/v1-blueprint.md`): the web app reads them from
//! `GET /billing/plans`.

use std::num::NonZeroU32;

use disblock_program::{Bilingual, CompiledProgram, ErrorLocation, Program, Transport};
use serde::{Deserialize, Serialize};
use sqlx::PgPool;
use thiserror::Error;
use time::OffsetDateTime;
use uuid::Uuid;

/// A Free account hosts this many Free bots; paid bots do not count.
pub const FREE_BOTS_PER_ACCOUNT: i64 = 3;

/// Credits buy executions past a bot's monthly quota in blocks of this many.
pub const CREDIT_BLOCK_EXECUTIONS: i32 = 1_000;
/// The price of one block of executions, in euro cents.
pub const CREDIT_BLOCK_CENTS: i64 = 50;
/// The credit top-ups on sale, in euro cents.
pub const CREDIT_TOP_UPS_CENTS: [i64; 3] = [500, 1_000, 2_000];
/// The highest monthly credit cap an owner can set on a bot, in euro cents.
pub const MAX_CREDIT_CAP_CENTS: i64 = 100_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Plan {
    Free,
    Nano,
    Starter,
    Pro,
    Ultra,
    Max,
}

/// What the images of an account can take in its Cloud.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct CloudQuota {
    pub bytes: i64,
    pub files: i64,
}

impl CloudQuota {
    const fn new(megabytes: i64, files: i64) -> Self {
        Self {
            bytes: megabytes * 1_000_000,
            files,
        }
    }

    /// The quota of `owner_id`. Plans are per bot but the Cloud belongs to the
    /// account: it has the Free quota, and each paid bot adds its plan's.
    pub async fn load(db: impl sqlx::PgExecutor<'_>, owner_id: Uuid) -> Result<Self, sqlx::Error> {
        let plans = sqlx::query_scalar!(
            "SELECT s.plan FROM bot_subscriptions s JOIN bots b ON b.id = s.bot_id
             WHERE b.owner_id = $1 AND s.status IN ('active', 'trialing')",
            owner_id,
        )
        .fetch_all(db)
        .await?;
        Ok(plans
            .iter()
            .filter_map(|plan| Plan::from_subscription(plan))
            .map(|plan| plan.limits().cloud)
            .fold(Plan::Free.limits().cloud, |total, added| Self {
                bytes: total.bytes + added.bytes,
                files: total.files + added.files,
            }))
    }
}

/// What a plan costs and allows. `None` means unlimited.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Limits {
    pub price_month_cents: u32,
    pub price_year_cents: u32,
    pub monthly_executions: i32,
    pub max_guilds: Option<u32>,
    pub saved_variables: Option<usize>,
    pub history_days: i32,
    pub versions: Option<i64>,
    /// What every account has on Free, and what each paid bot adds to it.
    pub cloud: CloudQuota,
    /// Gateway events and scheduled tasks.
    pub gateway: bool,
    pub presence: bool,
    pub watermark: bool,
    pub priority_support: bool,
    /// Requests to the public API, for the whole account: its best plan counts.
    pub api_requests_per_minute: NonZeroU32,
    /// The addresses told what happens to the bot.
    pub outgoing_webhooks: i64,
}

const fn per_minute(requests: u32) -> NonZeroU32 {
    NonZeroU32::new(requests).expect("a plan allows at least a request a minute")
}

impl Plan {
    /// From the cheapest to the dearest.
    pub const ALL: [Self; 6] = [
        Self::Free,
        Self::Nano,
        Self::Starter,
        Self::Pro,
        Self::Ultra,
        Self::Max,
    ];

    /// The plans on sale: every plan but Free.
    pub const PAID: [Self; 5] = [Self::Nano, Self::Starter, Self::Pro, Self::Ultra, Self::Max];

    #[must_use]
    pub const fn limits(self) -> Limits {
        match self {
            Self::Free => Limits {
                price_month_cents: 0,
                price_year_cents: 0,
                monthly_executions: 1_000,
                max_guilds: Some(50),
                saved_variables: Some(5),
                history_days: 7,
                versions: Some(10),
                cloud: CloudQuota::new(20, 50),
                gateway: false,
                presence: false,
                watermark: true,
                priority_support: false,
                api_requests_per_minute: per_minute(60),
                outgoing_webhooks: 1,
            },
            Self::Nano => Limits {
                price_month_cents: 199,
                price_year_cents: 2_000,
                monthly_executions: 5_000,
                max_guilds: Some(100),
                saved_variables: Some(25),
                history_days: 7,
                versions: Some(20),
                cloud: CloudQuota::new(100, 200),
                gateway: false,
                presence: false,
                watermark: false,
                priority_support: false,
                api_requests_per_minute: per_minute(60),
                outgoing_webhooks: 1,
            },
            Self::Starter => Limits {
                price_month_cents: 399,
                price_year_cents: 4_000,
                monthly_executions: 10_000,
                max_guilds: Some(250),
                saved_variables: Some(100),
                history_days: 14,
                versions: Some(30),
                cloud: CloudQuota::new(500, 1_000),
                gateway: true,
                presence: true,
                watermark: false,
                priority_support: false,
                api_requests_per_minute: per_minute(90),
                outgoing_webhooks: 2,
            },
            Self::Pro => Limits {
                price_month_cents: 799,
                price_year_cents: 8_000,
                monthly_executions: 25_000,
                max_guilds: Some(1_000),
                saved_variables: None,
                history_days: 30,
                versions: Some(50),
                cloud: CloudQuota::new(5_000, 10_000),
                gateway: true,
                presence: true,
                watermark: false,
                priority_support: false,
                api_requests_per_minute: per_minute(120),
                outgoing_webhooks: 3,
            },
            Self::Ultra => Limits {
                price_month_cents: 1_599,
                price_year_cents: 16_000,
                monthly_executions: 60_000,
                max_guilds: Some(5_000),
                saved_variables: None,
                history_days: 90,
                versions: None,
                cloud: CloudQuota::new(20_000, 40_000),
                gateway: true,
                presence: true,
                watermark: false,
                priority_support: true,
                api_requests_per_minute: per_minute(300),
                outgoing_webhooks: 10,
            },
            Self::Max => Limits {
                price_month_cents: 3_199,
                price_year_cents: 32_000,
                monthly_executions: 150_000,
                max_guilds: Some(25_000),
                saved_variables: None,
                history_days: 180,
                versions: None,
                cloud: CloudQuota::new(50_000, 100_000),
                gateway: true,
                presence: true,
                watermark: false,
                priority_support: true,
                api_requests_per_minute: per_minute(600),
                outgoing_webhooks: 25,
            },
        }
    }

    /// The value stored on a subscription row; `None` for Free, which has none.
    #[must_use]
    pub const fn subscription_value(self) -> Option<&'static str> {
        match self {
            Self::Free => None,
            Self::Nano => Some("nano"),
            Self::Starter => Some("starter"),
            Self::Pro => Some("pro"),
            Self::Ultra => Some("ultra"),
            Self::Max => Some("max"),
        }
    }

    /// The plan stored on a subscription row.
    #[must_use]
    pub fn from_subscription(plan: &str) -> Option<Self> {
        Self::PAID
            .into_iter()
            .find(|paid| paid.subscription_value() == Some(plan))
    }

    /// Whether a bot in `guilds` servers is over this plan's server count.
    #[must_use]
    pub fn exceeds_guilds(self, guilds: Option<i32>) -> bool {
        match (self.limits().max_guilds, guilds) {
            (Some(max), Some(guilds)) => u32::try_from(guilds).is_ok_and(|guilds| guilds > max),
            _ => false,
        }
    }

    /// The cheapest plan that keeps `variables` saved variables.
    #[must_use]
    pub fn for_variables(variables: usize) -> Self {
        Self::ALL
            .into_iter()
            .find(|plan| {
                plan.limits()
                    .saved_variables
                    .is_none_or(|limit| variables <= limit)
            })
            .unwrap_or(Self::Max)
    }

    #[must_use]
    pub const fn name(self) -> &'static str {
        match self {
            Self::Free => "Free",
            Self::Nano => "Nano",
            Self::Starter => "Starter",
            Self::Pro => "Pro",
            Self::Ultra => "Ultra",
            Self::Max => "Max",
        }
    }
}

/// The bot's plan does not allow this; `plan` is the first one that does.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
#[error("{message}")]
pub struct PlanRequired {
    pub message: Bilingual,
    pub plan: Plan,
    pub location: Option<Box<ErrorLocation>>,
}

/// A bot's current plan and the end of its gateway grace period.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct BotPlan {
    pub plan: Plan,
    pub gateway_grace_until: Option<OffsetDateTime>,
}

impl BotPlan {
    /// The plan of a bot, restricted to `owner_id`'s bots when given.
    pub async fn load(
        db: &PgPool,
        bot_id: Uuid,
        owner_id: Option<Uuid>,
    ) -> Result<Option<Self>, sqlx::Error> {
        let row = sqlx::query!(
            r#"SELECT b.gateway_grace_until, s.plan AS "plan?"
               FROM bots b
               LEFT JOIN bot_subscriptions s
                 ON s.bot_id = b.id AND s.status IN ('active', 'trialing')
               WHERE b.id = $1 AND ($2::uuid IS NULL OR b.owner_id = $2)"#,
            bot_id,
            owner_id,
        )
        .fetch_optional(db)
        .await?;
        Ok(row.map(|row| Self {
            plan: row
                .plan
                .as_deref()
                .and_then(Plan::from_subscription)
                .unwrap_or(Plan::Free),
            gateway_grace_until: row.gateway_grace_until,
        }))
    }

    /// Whether gateway triggers run: from Starter, or below it during the
    /// grace period of bots that existed when plans shipped.
    #[must_use]
    pub fn allows_gateway(&self, now: OffsetDateTime) -> bool {
        self.plan.limits().gateway || self.gateway_grace_until.is_some_and(|until| until > now)
    }

    #[must_use]
    pub fn allows(&self, transport: Transport, now: OffsetDateTime) -> bool {
        match transport {
            Transport::Interaction => true,
            Transport::Gateway => self.allows_gateway(now),
            Transport::Schedule => self.plan.limits().gateway,
        }
    }

    /// Refuse a custom status and activity on a plan without presence.
    pub fn check_presence(&self) -> Result<(), PlanRequired> {
        if self.plan.limits().presence {
            return Ok(());
        }
        Err(PlanRequired {
            message: Bilingual::new(
                "a custom status needs Starter: upgrade this bot to set its presence",
                "un statut personnalisé demande Starter : passez ce bot à Starter pour régler sa présence",
            ),
            plan: Plan::Starter,
            location: None,
        })
    }

    /// Refuse a program that needs a higher plan, pointing at the first
    /// trigger the plan does not allow.
    pub fn check_program(
        &self,
        program: &Program,
        compiled: &CompiledProgram,
        now: OffsetDateTime,
    ) -> Result<(), PlanRequired> {
        if let Some((handler, transport)) = program
            .handlers
            .iter()
            .map(|handler| handler.trigger.transport())
            .enumerate()
            .find(|(_, transport)| !self.allows(*transport, now))
        {
            let message = match transport {
                Transport::Schedule => Bilingual::new(
                    "scheduled tasks need Starter: upgrade this bot to save this trigger",
                    "les tâches programmées demandent Starter : passez ce bot à Starter pour enregistrer ce déclencheur",
                ),
                _ => Bilingual::new(
                    format!(
                        "{} bots answer interactions only: upgrade this bot to Starter to use gateway events",
                        self.plan.name()
                    ),
                    format!(
                        "les bots {} ne répondent qu'aux interactions : passez ce bot à Starter pour utiliser les événements de la passerelle",
                        self.plan.name()
                    ),
                ),
            };
            return Err(PlanRequired {
                message,
                plan: Plan::Starter,
                location: Some(Box::new(ErrorLocation {
                    handler,
                    ..ErrorLocation::default()
                })),
            });
        }
        let variables = compiled.saved_variable_count();
        if let Some(limit) = self.plan.limits().saved_variables
            && variables > limit
        {
            let needed = Plan::for_variables(variables);
            let needed_name = needed.name();
            return Err(PlanRequired {
                message: Bilingual::new(
                    format!(
                        "the {} plan keeps up to {limit} saved variables and this program uses {variables}: upgrade this bot to {needed_name}",
                        self.plan.name()
                    ),
                    format!(
                        "l'offre {} garde jusqu'à {limit} variables enregistrées et ce programme en utilise {variables} : passez ce bot à {needed_name}",
                        self.plan.name()
                    ),
                ),
                plan: needed,
                location: None,
            });
        }
        Ok(())
    }

    /// Drop the triggers the plan does not run. The saved program is kept, so
    /// an upgrade brings them back.
    pub fn retain_allowed(&self, program: &mut Program, now: OffsetDateTime) {
        program
            .handlers
            .retain(|handler| self.allows(handler.trigger.transport(), now));
    }
}

/// The best plan among the bots of `owner_id`, for the limits that count for a
/// whole account.
pub async fn best_plan(db: &PgPool, owner_id: Uuid) -> Result<Plan, sqlx::Error> {
    let plans = sqlx::query_scalar!(
        "SELECT DISTINCT s.plan
         FROM bots b
         JOIN bot_subscriptions s ON s.bot_id = b.id AND s.status IN ('active', 'trialing')
         WHERE b.owner_id = $1",
        owner_id,
    )
    .fetch_all(db)
    .await?;
    Ok(plans
        .iter()
        .filter_map(|plan| Plan::from_subscription(plan))
        .max()
        .unwrap_or(Plan::Free))
}

/// Bots of `owner_id` without an active subscription.
pub async fn free_bot_count(db: &PgPool, owner_id: Uuid) -> Result<i64, sqlx::Error> {
    sqlx::query_scalar!(
        r#"SELECT count(*) AS "count!" FROM bots b
           WHERE b.owner_id = $1
             AND NOT EXISTS (
               SELECT 1 FROM bot_subscriptions s
               WHERE s.bot_id = b.id AND s.status IN ('active', 'trialing')
             )"#,
        owner_id,
    )
    .fetch_one(db)
    .await
}

/// Delete execution history older than each bot's plan keeps.
pub async fn delete_expired_executions(db: &PgPool) -> Result<u64, sqlx::Error> {
    let result = sqlx::query!(
        "DELETE FROM executions e
         USING bots b
         LEFT JOIN bot_subscriptions s
           ON s.bot_id = b.id AND s.status IN ('active', 'trialing')
         WHERE e.bot_id = b.id
           AND e.created_at < now() - make_interval(days => CASE s.plan
             WHEN 'nano' THEN $2::int4
             WHEN 'starter' THEN $3::int4
             WHEN 'pro' THEN $4::int4
             WHEN 'ultra' THEN $5::int4
             WHEN 'max' THEN $6::int4
             ELSE $1::int4
           END)",
        Plan::Free.limits().history_days,
        Plan::Nano.limits().history_days,
        Plan::Starter.limits().history_days,
        Plan::Pro.limits().history_days,
        Plan::Ultra.limits().history_days,
        Plan::Max.limits().history_days,
    )
    .execute(db)
    .await?;
    Ok(result.rows_affected())
}

#[cfg(test)]
mod tests {
    use disblock_program::{CompiledProgram, Program};
    use sqlx::PgPool;
    use time::{Duration, OffsetDateTime};
    use uuid::Uuid;

    use super::{
        BotPlan, CREDIT_BLOCK_CENTS, CREDIT_BLOCK_EXECUTIONS, CREDIT_TOP_UPS_CENTS,
        FREE_BOTS_PER_ACCOUNT, MAX_CREDIT_CAP_CENTS, Plan, PlanRequired, delete_expired_executions,
        free_bot_count,
    };

    const JOIN: &str = r#"{"type":"member_join"}"#;
    const HOURLY: &str = r#"{"type":"schedule","interval":1,"unit":"hours"}"#;
    const COMMAND: &str = r#"{"type":"slash_command","name":"ping","description":"Ping"}"#;

    /// A program with one handler per trigger sending a message, the last one
    /// changing `variables` distinct server variables instead when given.
    fn build(triggers: &[&str], variables: usize) -> (Program, CompiledProgram) {
        let send = r#"{"type":"send_message","channel_id":"123456789012345678","content":"hi"}"#
            .to_owned();
        let changes: Vec<String> = (0..variables)
            .map(|index| {
                format!(
                    r#"{{"type":"change_variable","scope":"server","name":"v{index}","by":{{"type":"number","value":1}}}}"#
                )
            })
            .collect();
        let handlers: Vec<String> = triggers
            .iter()
            .enumerate()
            .map(|(index, trigger)| {
                let actions = if index + 1 == triggers.len() && !changes.is_empty() {
                    changes.join(",")
                } else {
                    send.clone()
                };
                format!(r#"{{"trigger":{trigger},"actions":[{actions}]}}"#)
            })
            .collect();
        let program: Program =
            serde_json::from_str(&format!(r#"{{"handlers":[{}]}}"#, handlers.join(",")))
                .expect("valid json");
        let compiled = program.compile().expect("valid program");
        (program, compiled)
    }

    fn free(grace: Option<Duration>) -> BotPlan {
        BotPlan {
            plan: Plan::Free,
            gateway_grace_until: grace.map(|grace| OffsetDateTime::now_utc() + grace),
        }
    }

    fn paid(plan: Plan) -> BotPlan {
        BotPlan {
            plan,
            gateway_grace_until: None,
        }
    }

    fn refused_handler(result: Result<(), PlanRequired>) -> Option<usize> {
        match result {
            Err(PlanRequired {
                plan: Plan::Starter,
                location,
                ..
            }) => location.map(|location| location.handler),
            other => panic!("expected a Starter requirement, got {other:?}"),
        }
    }

    /// The plans as the public pricing page shows them (`web/src/data/planGrid.ts`).
    const PLAN_GRID: &str =
        include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/../../plan-grid.json"));

    #[test]
    fn the_public_plan_grid_matches_the_limits() {
        let grid: serde_json::Value = serde_json::from_str(PLAN_GRID).expect("valid plan grid");
        let plans = Plan::ALL
            .iter()
            .map(|plan| serde_json::json!({ "plan": plan, "limits": plan.limits() }))
            .collect::<Vec<_>>();
        assert_eq!(grid["plans"], serde_json::Value::Array(plans));
        assert_eq!(grid["free_bots_per_account"], FREE_BOTS_PER_ACCOUNT);
        assert_eq!(
            grid["credits"],
            serde_json::json!({
                "block_executions": CREDIT_BLOCK_EXECUTIONS,
                "block_cents": CREDIT_BLOCK_CENTS,
                "top_ups_cents": CREDIT_TOP_UPS_CENTS,
                "max_cap_cents": MAX_CREDIT_CAP_CENTS,
            })
        );
    }

    #[test]
    fn plans_match_the_decided_grid() {
        let free = Plan::Free.limits();
        assert_eq!(
            (
                free.monthly_executions,
                free.max_guilds,
                free.saved_variables
            ),
            (1_000, Some(50), Some(5))
        );
        assert_eq!((free.history_days, free.versions), (7, Some(10)));
        assert!(!free.gateway && !free.presence && free.watermark);

        let nano = Plan::Nano.limits();
        assert_eq!(
            (nano.price_month_cents, nano.price_year_cents),
            (199, 2_000)
        );
        assert_eq!(
            (
                nano.monthly_executions,
                nano.max_guilds,
                nano.saved_variables
            ),
            (5_000, Some(100), Some(25))
        );
        assert_eq!((nano.history_days, nano.versions), (7, Some(20)));
        assert!(!nano.gateway && !nano.presence && !nano.watermark);

        let starter = Plan::Starter.limits();
        assert_eq!(
            (starter.price_month_cents, starter.price_year_cents),
            (399, 4_000)
        );
        assert_eq!(
            (
                starter.monthly_executions,
                starter.max_guilds,
                starter.saved_variables
            ),
            (10_000, Some(250), Some(100))
        );
        assert_eq!((starter.history_days, starter.versions), (14, Some(30)));
        assert!(starter.gateway && starter.presence && !starter.watermark);

        let pro = Plan::Pro.limits();
        assert_eq!((pro.price_month_cents, pro.price_year_cents), (799, 8_000));
        assert_eq!(
            (pro.monthly_executions, pro.max_guilds),
            (25_000, Some(1_000))
        );
        assert_eq!((pro.history_days, pro.versions), (30, Some(50)));
        assert!(pro.gateway && pro.presence && !pro.watermark && !pro.priority_support);

        let ultra = Plan::Ultra.limits();
        assert_eq!(
            (ultra.price_month_cents, ultra.price_year_cents),
            (1_599, 16_000)
        );
        assert_eq!(
            (ultra.monthly_executions, ultra.max_guilds),
            (60_000, Some(5_000))
        );
        assert_eq!((ultra.history_days, ultra.versions), (90, None));
        assert!(ultra.priority_support);

        let max = Plan::Max.limits();
        assert_eq!(
            (max.price_month_cents, max.price_year_cents),
            (3_199, 32_000)
        );
        assert_eq!(
            (max.monthly_executions, max.max_guilds),
            (150_000, Some(25_000))
        );
        assert_eq!((max.history_days, max.versions), (180, None));
        assert!(max.priority_support);

        assert_eq!(
            Plan::ALL.map(|plan| plan.limits().api_requests_per_minute.get()),
            [60, 60, 90, 120, 300, 600]
        );
        assert_eq!(
            Plan::ALL.map(|plan| plan.limits().outgoing_webhooks),
            [1, 1, 2, 3, 10, 25]
        );

        let cloud = Plan::ALL.map(|plan| {
            let cloud = plan.limits().cloud;
            (cloud.bytes, cloud.files)
        });
        assert_eq!(
            cloud,
            [
                (20_000_000, 50),
                (100_000_000, 200),
                (500_000_000, 1_000),
                (5_000_000_000, 10_000),
                (20_000_000_000, 40_000),
                (50_000_000_000, 100_000),
            ]
        );

        assert_eq!(FREE_BOTS_PER_ACCOUNT, 3);
        assert_eq!((CREDIT_BLOCK_EXECUTIONS, CREDIT_BLOCK_CENTS), (1_000, 50));
        assert_eq!(CREDIT_TOP_UPS_CENTS, [500, 1_000, 2_000]);
        for plan in Plan::PAID {
            let value = plan.subscription_value().expect("paid plans are stored");
            assert_eq!(Plan::from_subscription(value), Some(plan));
        }
        assert_eq!(Plan::Free.subscription_value(), None);
        assert_eq!(Plan::from_subscription("free"), None);
        assert!(Plan::ALL.is_sorted());
        assert_eq!(Plan::ALL[1..], Plan::PAID);
    }

    /// `None`, unlimited, is above every number.
    fn cap<T: TryInto<u64>>(limit: Option<T>) -> u64 {
        limit.map_or(u64::MAX, |limit| limit.try_into().unwrap_or(u64::MAX))
    }

    #[test]
    fn a_dearer_plan_never_allows_less() {
        for [lower, higher] in Plan::ALL.array_windows() {
            let (low, high) = (lower.limits(), higher.limits());
            assert!(low.price_month_cents < high.price_month_cents);
            assert!(low.price_year_cents < high.price_year_cents);
            assert!(low.monthly_executions < high.monthly_executions);
            assert!(cap(low.max_guilds) < cap(high.max_guilds));
            assert!(cap(low.saved_variables) <= cap(high.saved_variables));
            assert!(low.history_days <= high.history_days);
            assert!(cap(low.versions) <= cap(high.versions));
            assert!(low.api_requests_per_minute <= high.api_requests_per_minute);
            assert!(low.outgoing_webhooks <= high.outgoing_webhooks);
            assert!(low.gateway <= high.gateway && low.presence <= high.presence);
            assert!(low.priority_support <= high.priority_support);
            assert!(low.watermark >= high.watermark);
        }
        let first = |allows: fn(super::Limits) -> bool| {
            Plan::ALL.into_iter().find(|plan| allows(plan.limits()))
        };
        // The plan that refusals name.
        assert_eq!(first(|limits| limits.gateway), Some(Plan::Starter));
        assert_eq!(first(|limits| limits.presence), Some(Plan::Starter));
    }

    #[test]
    fn free_bots_save_interactions_only() {
        let now = OffsetDateTime::now_utc();
        let (program, compiled) = build(&[COMMAND], 0);
        assert!(free(None).check_program(&program, &compiled, now).is_ok());

        let (program, compiled) = build(&[COMMAND, JOIN], 0);
        assert_eq!(
            refused_handler(free(None).check_program(&program, &compiled, now)),
            Some(1)
        );
        let (program, compiled) = build(&[HOURLY], 0);
        assert_eq!(
            refused_handler(free(None).check_program(&program, &compiled, now)),
            Some(0)
        );
    }

    #[test]
    fn the_grace_period_keeps_gateway_triggers_but_not_schedules() {
        let now = OffsetDateTime::now_utc();
        let in_grace = free(Some(Duration::days(30)));
        let (program, compiled) = build(&[JOIN], 0);
        assert!(in_grace.check_program(&program, &compiled, now).is_ok());
        let (program, compiled) = build(&[HOURLY], 0);
        assert_eq!(
            refused_handler(in_grace.check_program(&program, &compiled, now)),
            Some(0)
        );

        let expired = free(Some(-Duration::days(1)));
        let (program, compiled) = build(&[JOIN], 0);
        assert_eq!(
            refused_handler(expired.check_program(&program, &compiled, now)),
            Some(0)
        );
    }

    #[test]
    fn free_bots_keep_five_saved_variables() {
        let now = OffsetDateTime::now_utc();
        let (program5, compiled5) = build(&[COMMAND], 5);
        assert!(free(None).check_program(&program5, &compiled5, now).is_ok());
        let (program6, compiled6) = build(&[COMMAND], 6);
        let refusal = free(None)
            .check_program(&program6, &compiled6, now)
            .expect_err("over the limit");
        assert_eq!((refusal.plan, refusal.location), (Plan::Nano, None));
        assert!(refusal.message.en.ends_with("upgrade this bot to Nano"));
        assert!(
            paid(Plan::Nano)
                .check_program(&program6, &compiled6, now)
                .is_ok()
        );
    }

    #[test]
    fn a_refused_variable_names_the_first_plan_that_keeps_them() {
        for (variables, plan) in [
            (5, Plan::Free),
            (6, Plan::Nano),
            (25, Plan::Nano),
            (26, Plan::Starter),
            (100, Plan::Starter),
            (101, Plan::Pro),
            (100_000, Plan::Pro),
        ] {
            assert_eq!(Plan::for_variables(variables), plan, "{variables}");
        }
    }

    #[test]
    fn nano_bots_save_interactions_only() {
        let now = OffsetDateTime::now_utc();
        for trigger in [JOIN, HOURLY] {
            let (program, compiled) = build(&[COMMAND, trigger], 0);
            assert_eq!(
                refused_handler(paid(Plan::Nano).check_program(&program, &compiled, now)),
                Some(1)
            );
        }
        let (mut program, _) = build(&[COMMAND, JOIN, HOURLY], 0);
        paid(Plan::Nano).retain_allowed(&mut program, now);
        assert_eq!(program.handlers.len(), 1);
    }

    #[test]
    fn presence_starts_with_starter() {
        for refused in [free(Some(Duration::days(30))), paid(Plan::Nano)] {
            assert!(matches!(
                refused.check_presence(),
                Err(PlanRequired {
                    plan: Plan::Starter,
                    ..
                })
            ));
        }
        for plan in [Plan::Starter, Plan::Pro, Plan::Ultra, Plan::Max] {
            assert!(paid(plan).check_presence().is_ok());
        }
    }

    #[test]
    fn starter_and_above_save_every_trigger() {
        let now = OffsetDateTime::now_utc();
        let (program, compiled) = build(&[COMMAND, JOIN, HOURLY], 0);
        for plan in [Plan::Starter, Plan::Pro, Plan::Ultra, Plan::Max] {
            assert!(paid(plan).check_program(&program, &compiled, now).is_ok());
        }
    }

    #[test]
    fn the_runtime_drops_triggers_the_plan_does_not_run() {
        let now = OffsetDateTime::now_utc();
        let (mut program, _) = build(&[COMMAND, JOIN, HOURLY], 0);
        free(Some(Duration::days(30))).retain_allowed(&mut program, now);
        assert_eq!(program.handlers.len(), 2);
        free(None).retain_allowed(&mut program, now);
        assert_eq!(program.handlers.len(), 1);
    }

    #[test]
    fn server_caps_follow_the_plan() {
        assert!(!Plan::Free.exceeds_guilds(Some(50)));
        assert!(Plan::Free.exceeds_guilds(Some(51)));
        assert!(!Plan::Free.exceeds_guilds(None));
        for (plan, servers) in [
            (Plan::Nano, 100),
            (Plan::Starter, 250),
            (Plan::Pro, 1_000),
            (Plan::Ultra, 5_000),
            (Plan::Max, 25_000),
        ] {
            assert!(!plan.exceeds_guilds(Some(servers)));
            assert!(plan.exceeds_guilds(Some(servers + 1)));
        }
    }

    async fn user(db: &PgPool) -> Uuid {
        let owner = Uuid::new_v4();
        sqlx::query!(
            "INSERT INTO users (id, discord_id, username) VALUES ($1, $2, 'owner')",
            owner,
            owner.to_string(),
        )
        .execute(db)
        .await
        .expect("user");
        owner
    }

    async fn bot(db: &PgPool, owner: Uuid, plan: Option<&str>) -> Uuid {
        let bot = Uuid::new_v4();
        sqlx::query!(
            "INSERT INTO bots (id, owner_id, application_id, name)
             VALUES ($1, $2, $3, 'bot')",
            bot,
            owner,
            bot.to_string(),
        )
        .execute(db)
        .await
        .expect("bot");
        if let Some(plan) = plan {
            sqlx::query!(
                "INSERT INTO bot_subscriptions
                   (bot_id, stripe_subscription_id, stripe_customer_id, status, plan, source_event_created_at)
                 VALUES ($1, $2, 'cus_1', 'active', $3, now())",
                bot,
                format!("sub_{bot}"),
                plan,
            )
            .execute(db)
            .await
            .expect("subscription");
        }
        bot
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn paid_bots_do_not_count_against_free_bots(db: PgPool) {
        let owner = user(&db).await;
        bot(&db, owner, None).await;
        bot(&db, owner, None).await;
        bot(&db, owner, Some("pro")).await;
        bot(&db, owner, Some("max")).await;
        assert_eq!(free_bot_count(&db, owner).await.expect("count"), 2);
        bot(&db, owner, None).await;
        assert_eq!(
            free_bot_count(&db, owner).await.expect("count"),
            FREE_BOTS_PER_ACCOUNT
        );
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn loads_the_plan_of_an_owned_bot(db: PgPool) {
        let owner = user(&db).await;
        let ultra = bot(&db, owner, Some("ultra")).await;
        let loaded = BotPlan::load(&db, ultra, Some(owner))
            .await
            .expect("query")
            .expect("owned");
        assert_eq!(loaded.plan, Plan::Ultra);
        assert!(loaded.gateway_grace_until.is_none());
        assert!(
            BotPlan::load(&db, ultra, Some(Uuid::new_v4()))
                .await
                .expect("query")
                .is_none()
        );
        let free_bot = bot(&db, owner, None).await;
        let loaded = BotPlan::load(&db, free_bot, None)
            .await
            .expect("query")
            .expect("exists");
        assert_eq!(loaded.plan, Plan::Free);
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn keeps_execution_history_as_long_as_the_plan_allows(db: PgPool) {
        let owner = user(&db).await;
        let free_bot = bot(&db, owner, None).await;
        let pro_bot = bot(&db, owner, Some("pro")).await;
        let max_bot = bot(&db, owner, Some("max")).await;
        for bot in [free_bot, pro_bot, max_bot] {
            sqlx::query!(
                "INSERT INTO bot_environments (id, bot_id, slug, application_id, token_nonce, token_ciphertext)
                 VALUES ($1, $1, 'production', $2, '\\x00', '\\x00')",
                bot,
                bot.to_string(),
            )
            .execute(&db)
            .await
            .expect("environment");
            for days in [6, 8, 31, 179, 181] {
                sqlx::query!(
                    "INSERT INTO executions (bot_id, environment_id, trigger, success, duration_ms, created_at)
                     VALUES ($1, $1, 'test', true, 1, now() - make_interval(days => $2::int4))",
                    bot,
                    days,
                )
                .execute(&db)
                .await
                .expect("execution");
            }
        }
        delete_expired_executions(&db).await.expect("cleanup");
        let kept = |bot: Uuid| {
            let db = db.clone();
            async move {
                sqlx::query_scalar!(
                    r#"SELECT count(*) AS "count!" FROM executions WHERE bot_id = $1"#,
                    bot
                )
                .fetch_one(&db)
                .await
                .expect("count")
            }
        };
        assert_eq!(kept(free_bot).await, 1);
        assert_eq!(kept(pro_bot).await, 2);
        assert_eq!(kept(max_bot).await, 4);
    }
}
