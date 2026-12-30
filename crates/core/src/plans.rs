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
    Pro,
    Ultra,
    Max,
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
    pub const ALL: [Self; 4] = [Self::Free, Self::Pro, Self::Ultra, Self::Max];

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
                gateway: false,
                presence: false,
                watermark: true,
                priority_support: false,
                api_requests_per_minute: per_minute(60),
                outgoing_webhooks: 1,
            },
            Self::Pro => Limits {
                price_month_cents: 600,
                price_year_cents: 6_000,
                monthly_executions: 25_000,
                max_guilds: Some(2_500),
                saved_variables: None,
                history_days: 30,
                versions: Some(50),
                gateway: true,
                presence: true,
                watermark: false,
                priority_support: false,
                api_requests_per_minute: per_minute(120),
                outgoing_webhooks: 3,
            },
            Self::Ultra => Limits {
                price_month_cents: 2_000,
                price_year_cents: 20_000,
                monthly_executions: 100_000,
                max_guilds: None,
                saved_variables: None,
                history_days: 90,
                versions: None,
                gateway: true,
                presence: true,
                watermark: false,
                priority_support: true,
                api_requests_per_minute: per_minute(300),
                outgoing_webhooks: 10,
            },
            Self::Max => Limits {
                price_month_cents: 5_000,
                price_year_cents: 50_000,
                monthly_executions: 1_000_000,
                max_guilds: None,
                saved_variables: None,
                history_days: 180,
                versions: None,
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
            Self::Pro => Some("pro"),
            Self::Ultra => Some("ultra"),
            Self::Max => Some("max"),
        }
    }

    /// The plan stored on a subscription row.
    #[must_use]
    pub fn from_subscription(plan: &str) -> Option<Self> {
        match plan {
            "pro" => Some(Self::Pro),
            "ultra" => Some(Self::Ultra),
            "max" => Some(Self::Max),
            _ => None,
        }
    }

    /// Whether a bot in `guilds` servers is over this plan's server count.
    #[must_use]
    pub fn exceeds_guilds(self, guilds: Option<i32>) -> bool {
        match (self.limits().max_guilds, guilds) {
            (Some(max), Some(guilds)) => u32::try_from(guilds).is_ok_and(|guilds| guilds > max),
            _ => false,
        }
    }

    #[must_use]
    pub const fn name(self) -> &'static str {
        match self {
            Self::Free => "Free",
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

    /// Whether gateway triggers run: on a paid plan, or on Free during the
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
                "a custom status needs Pro: upgrade this bot to set its presence",
                "un statut personnalisé demande Pro : passez ce bot à Pro pour régler sa présence",
            ),
            plan: Plan::Pro,
            location: None,
        })
    }

    /// Refuse a program that needs a paid plan, pointing at the first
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
                    "scheduled tasks need Pro: upgrade this bot to save this trigger",
                    "les tâches programmées demandent Pro : passez ce bot à Pro pour enregistrer ce déclencheur",
                ),
                _ => Bilingual::new(
                    "Free bots answer interactions only: upgrade this bot to Pro to use gateway events",
                    "les bots Free ne répondent qu'aux interactions : passez ce bot à Pro pour utiliser les événements de la passerelle",
                ),
            };
            return Err(PlanRequired {
                message,
                plan: Plan::Pro,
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
            return Err(PlanRequired {
                message: Bilingual::new(
                    format!(
                        "the {} plan keeps up to {limit} saved variables and this program uses {variables}: upgrade this bot to Pro",
                        self.plan.name()
                    ),
                    format!(
                        "l'offre {} garde jusqu'à {limit} variables enregistrées et ce programme en utilise {variables} : passez ce bot à Pro",
                        self.plan.name()
                    ),
                ),
                plan: Plan::Pro,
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
             WHEN 'pro' THEN $2::int4
             WHEN 'ultra' THEN $3::int4
             WHEN 'max' THEN $4::int4
             ELSE $1::int4
           END)",
        Plan::Free.limits().history_days,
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

    fn refused_handler(result: Result<(), PlanRequired>) -> Option<usize> {
        match result {
            Err(PlanRequired {
                plan: Plan::Pro,
                location,
                ..
            }) => location.map(|location| location.handler),
            other => panic!("expected a Pro requirement, got {other:?}"),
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

        let pro = Plan::Pro.limits();
        assert_eq!((pro.price_month_cents, pro.price_year_cents), (600, 6_000));
        assert_eq!(
            (pro.monthly_executions, pro.max_guilds),
            (25_000, Some(2_500))
        );
        assert_eq!((pro.history_days, pro.versions), (30, Some(50)));
        assert!(pro.gateway && pro.presence && !pro.watermark && !pro.priority_support);

        let ultra = Plan::Ultra.limits();
        assert_eq!(
            (ultra.price_month_cents, ultra.price_year_cents),
            (2_000, 20_000)
        );
        assert_eq!(
            (ultra.monthly_executions, ultra.max_guilds),
            (100_000, None)
        );
        assert_eq!((ultra.history_days, ultra.versions), (90, None));
        assert!(ultra.priority_support);

        let max = Plan::Max.limits();
        assert_eq!(
            (max.price_month_cents, max.price_year_cents),
            (5_000, 50_000)
        );
        assert_eq!((max.monthly_executions, max.max_guilds), (1_000_000, None));
        assert_eq!((max.history_days, max.versions), (180, None));
        assert!(max.priority_support);

        assert_eq!(
            Plan::ALL.map(|plan| plan.limits().api_requests_per_minute.get()),
            [60, 120, 300, 600]
        );
        assert_eq!(
            Plan::ALL.map(|plan| plan.limits().outgoing_webhooks),
            [1, 3, 10, 25]
        );

        assert_eq!(FREE_BOTS_PER_ACCOUNT, 3);
        assert_eq!((CREDIT_BLOCK_EXECUTIONS, CREDIT_BLOCK_CENTS), (1_000, 50));
        assert_eq!(CREDIT_TOP_UPS_CENTS, [500, 1_000, 2_000]);
        for plan in [Plan::Pro, Plan::Ultra, Plan::Max] {
            let value = plan.subscription_value().expect("paid plans are stored");
            assert_eq!(Plan::from_subscription(value), Some(plan));
        }
        assert_eq!(Plan::Free.subscription_value(), None);
        assert!(Plan::Free < Plan::Pro && Plan::Pro < Plan::Ultra && Plan::Ultra < Plan::Max);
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
        assert_eq!(
            refused_handler(free(None).check_program(&program6, &compiled6, now)),
            None
        );
        let pro = BotPlan {
            plan: Plan::Pro,
            gateway_grace_until: None,
        };
        assert!(pro.check_program(&program6, &compiled6, now).is_ok());
    }

    #[test]
    fn presence_needs_a_paid_plan() {
        assert!(matches!(
            free(Some(Duration::days(30))).check_presence(),
            Err(PlanRequired {
                plan: Plan::Pro,
                ..
            })
        ));
        for plan in [Plan::Pro, Plan::Ultra, Plan::Max] {
            let bot_plan = BotPlan {
                plan,
                gateway_grace_until: None,
            };
            assert!(bot_plan.check_presence().is_ok());
        }
    }

    #[test]
    fn paid_plans_save_every_trigger() {
        let now = OffsetDateTime::now_utc();
        let (program, compiled) = build(&[COMMAND, JOIN, HOURLY], 0);
        for plan in [Plan::Pro, Plan::Ultra, Plan::Max] {
            let bot_plan = BotPlan {
                plan,
                gateway_grace_until: None,
            };
            assert!(bot_plan.check_program(&program, &compiled, now).is_ok());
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
        assert!(!Plan::Pro.exceeds_guilds(Some(2_500)));
        assert!(Plan::Pro.exceeds_guilds(Some(2_501)));
        assert!(!Plan::Ultra.exceeds_guilds(Some(1_000_000)));
        assert!(!Plan::Max.exceeds_guilds(Some(1_000_000)));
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
