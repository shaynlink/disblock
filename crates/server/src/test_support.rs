//! Database fixtures shared by the server's `sqlx::test` suites.

use sqlx::PgPool;
use uuid::Uuid;

use crate::crypto::TokenCipher;
use crate::outgoing_webhooks::events::EventKind;

/// A bot with both of its environments, as an owner who configured a test
/// application has it. Production shares the bot's id, as every production
/// environment does.
pub struct EnvironmentFixture {
    pub bot: Uuid,
    pub production: Uuid,
    pub test: Uuid,
}

pub async fn bot_with_environments(db: &PgPool) -> EnvironmentFixture {
    let owner = Uuid::new_v4();
    let bot = Uuid::new_v4();
    let test = Uuid::new_v4();
    sqlx::query!(
        "INSERT INTO users (id, discord_id, username) VALUES ($1, $2, 'owner')",
        owner,
        owner.to_string(),
    )
    .execute(db)
    .await
    .expect("user");
    sqlx::query!(
        "INSERT INTO bots (id, owner_id, application_id, name) VALUES ($1, $2, $3, 'bot')",
        bot,
        owner,
        bot.to_string(),
    )
    .execute(db)
    .await
    .expect("bot");
    sqlx::query!(
        "INSERT INTO bot_environments (id, bot_id, slug, application_id, token_nonce, token_ciphertext)
         VALUES ($1, $1, 'production', $2, '\\x00', '\\x00'),
                ($3, $1, 'test', $4, '\\x00', '\\x00')",
        bot,
        bot.to_string(),
        test,
        test.to_string(),
    )
    .execute(db)
    .await
    .expect("environments");
    EnvironmentFixture {
        bot,
        production: bot,
        test,
    }
}

pub const WEBHOOK_SECRET: &str = "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw";

/// Put `bot` on `plan`, or back on Free with `None`.
pub async fn subscribe(db: &PgPool, bot: Uuid, plan: Option<&str>) {
    sqlx::query!("DELETE FROM bot_subscriptions WHERE bot_id = $1", bot)
        .execute(db)
        .await
        .expect("no subscription");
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
}

/// A webhook of `bot`, whatever its address: tests listen on this computer.
pub async fn outgoing_webhook(db: &PgPool, bot: Uuid, url: &str, events: &[EventKind]) -> Uuid {
    let id = Uuid::new_v4();
    let secret = TokenCipher::new(&[7_u8; 32])
        .seal_outgoing_webhook_secret(id, WEBHOOK_SECRET)
        .expect("sealed secret");
    let events: Vec<String> = events
        .iter()
        .map(|event| event.as_str().to_owned())
        .collect();
    sqlx::query!(
        "INSERT INTO outgoing_webhooks (id, bot_id, url, events, secret_nonce, secret_ciphertext)
         VALUES ($1, $2, $3, $4, $5, $6)",
        id,
        bot,
        url,
        &events,
        secret.nonce,
        secret.ciphertext,
    )
    .execute(db)
    .await
    .expect("webhook");
    id
}

/// The event and the `data` of each delivery of `webhook`, oldest first.
pub async fn queued_events(db: &PgPool, webhook: Uuid) -> Vec<(String, serde_json::Value)> {
    sqlx::query!(
        r#"SELECT event, payload->'data' AS "data!" FROM webhook_deliveries
           WHERE webhook_id = $1 ORDER BY created_at, id"#,
        webhook,
    )
    .fetch_all(db)
    .await
    .expect("deliveries")
    .into_iter()
    .map(|row| (row.event, row.data))
    .collect()
}
