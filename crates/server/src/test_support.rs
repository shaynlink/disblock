//! Database fixtures shared by the server's `sqlx::test` suites.

use sqlx::PgPool;
use uuid::Uuid;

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
