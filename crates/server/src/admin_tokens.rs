//! CLI-only management of personal admin tokens stored in `admin_tokens`.
//!
//! No HTTP endpoint creates, lists, revokes, or deletes admin tokens. In
//! production and staging, this module connects via `ADMIN_TOKEN_DATABASE_URL`
//! using the restricted `disblock_token_admin` PostgreSQL role.

use std::env;
use std::time::Duration;

use base64::Engine as _;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use sha2::{Digest as _, Sha256};
use sqlx::PgPool;
use sqlx::postgres::PgPoolOptions;
use thiserror::Error;
use time::OffsetDateTime;
use time::format_description::well_known::Rfc3339;
use uuid::Uuid;

const TOKEN_PREFIX: &str = "disblock_adm_";
const MAX_LABEL_CHARS: usize = 100;

#[derive(Debug, Error)]
pub enum CliError {
    #[error("environment variable ADMIN_TOKEN_DATABASE_URL is not set")]
    MissingDatabaseUrl,
    #[error("{0}")]
    Usage(String),
    #[error("{0}")]
    NotFound(String),
    #[error("database: {0}")]
    Database(#[from] sqlx::Error),
}

#[derive(Debug, PartialEq, Eq)]
enum Command {
    Help,
    Add { discord_id: String, label: String },
    List,
    Revoke(Target),
    Delete(Target),
}

#[derive(Debug, PartialEq, Eq)]
enum Target {
    TokenId(Uuid),
    DiscordId(String),
}

#[derive(Debug)]
pub struct CreatedToken {
    pub id: Uuid,
    pub user_id: Uuid,
    pub discord_id: String,
    pub username: String,
    pub label: String,
    pub raw_token: String,
}

#[derive(Debug)]
pub struct TokenRecord {
    pub id: Uuid,
    pub discord_id: String,
    pub username: String,
    pub label: String,
    pub created_at: OffsetDateTime,
    pub last_used_at: Option<OffsetDateTime>,
    pub revoked_at: Option<OffsetDateTime>,
}

/// Hash a presented or newly generated admin token before storage or lookup.
pub fn hash_token(raw_token: &str) -> Vec<u8> {
    Sha256::digest(raw_token.as_bytes()).to_vec()
}

/// Execute `disblock-server admin-token ...` against `ADMIN_TOKEN_DATABASE_URL`.
pub async fn run_cli(args: &[String]) -> Result<(), CliError> {
    let command = parse_args(args)?;
    if command == Command::Help {
        print_usage();
        return Ok(());
    }

    let url = env::var("ADMIN_TOKEN_DATABASE_URL")
        .ok()
        .filter(|value| !value.trim().is_empty())
        .ok_or(CliError::MissingDatabaseUrl)?;
    let db = PgPoolOptions::new()
        .max_connections(1)
        .acquire_timeout(Duration::from_secs(15))
        .connect(&url)
        .await?;

    match command {
        Command::Help => unreachable!(),
        Command::Add { discord_id, label } => {
            let created = add(&db, &discord_id, &label).await?;
            println!(
                "Created admin token {} for {} (user {}, Discord ID {}, label {:?})",
                created.id, created.username, created.user_id, created.discord_id, created.label
            );
            println!("Token (shown once — save it in admin/.env.local):");
            println!("{}", created.raw_token);
        }
        Command::List => {
            let records = list(&db).await?;
            if records.is_empty() {
                println!("No admin tokens found.");
                return Ok(());
            }
            for record in records {
                let status = match record.revoked_at {
                    Some(at) => format!("revoked ({})", format_time(at)),
                    None => "active".to_owned(),
                };
                let last_used = record
                    .last_used_at
                    .map_or_else(|| "never".to_owned(), format_time);
                println!(
                    "{} | {} ({}) | label={:?} | status={} | created={} | last_used={}",
                    record.id,
                    record.username,
                    record.discord_id,
                    record.label,
                    status,
                    format_time(record.created_at),
                    last_used,
                );
            }
        }
        Command::Revoke(target) => {
            let count = revoke(&db, &target).await?;
            println!("Revoked {count} admin token(s).");
        }
        Command::Delete(target) => {
            let count = delete(&db, &target).await?;
            println!("Deleted {count} admin token(s).");
        }
    }
    Ok(())
}

fn format_time(timestamp: OffsetDateTime) -> String {
    timestamp
        .format(&Rfc3339)
        .unwrap_or_else(|_| timestamp.to_string())
}

fn print_usage() {
    println!(
        "\
Usage:
  disblock-server admin-token add --discord-id <DISCORD_ID> [--label <LABEL>]
  disblock-server admin-token list
  disblock-server admin-token revoke (<TOKEN_UUID> | --discord-id <DISCORD_ID>)
  disblock-server admin-token delete (<TOKEN_UUID> | --discord-id <DISCORD_ID>)

Connects with ADMIN_TOKEN_DATABASE_URL (disblock_token_admin role)."
    );
}

fn parse_args(args: &[String]) -> Result<Command, CliError> {
    let Some((sub, rest)) = args.split_first() else {
        return Ok(Command::Help);
    };
    match sub.as_str() {
        "-h" | "--help" | "help" => Ok(Command::Help),
        "add" => parse_add(rest),
        "list" => {
            if rest.is_empty() {
                Ok(Command::List)
            } else {
                Err(CliError::Usage("`list` takes no arguments".to_owned()))
            }
        }
        "revoke" => parse_target(rest, "revoke").map(Command::Revoke),
        "delete" => parse_target(rest, "delete").map(Command::Delete),
        other => Err(CliError::Usage(format!(
            "unknown subcommand `{other}` (expected add, list, revoke, or delete)"
        ))),
    }
}

fn parse_add(args: &[String]) -> Result<Command, CliError> {
    let mut discord_id: Option<String> = None;
    let mut label = "default".to_owned();
    let mut index = 0;
    while index < args.len() {
        match args[index].as_str() {
            "--discord-id" => {
                index += 1;
                let value = args.get(index).ok_or_else(|| {
                    CliError::Usage("missing value for `--discord-id`".to_owned())
                })?;
                discord_id = Some(value.trim().to_owned());
            }
            "--label" => {
                index += 1;
                let value = args
                    .get(index)
                    .ok_or_else(|| CliError::Usage("missing value for `--label`".to_owned()))?;
                label = value.trim().to_owned();
            }
            other => {
                return Err(CliError::Usage(format!("unexpected argument `{other}`")));
            }
        }
        index += 1;
    }
    let discord_id = discord_id
        .filter(|value| !value.is_empty())
        .ok_or_else(|| CliError::Usage("`add` requires `--discord-id <DISCORD_ID>`".to_owned()))?;
    if label.is_empty() || label.chars().count() > MAX_LABEL_CHARS {
        return Err(CliError::Usage(format!(
            "`--label` must be 1 to {MAX_LABEL_CHARS} characters"
        )));
    }
    Ok(Command::Add { discord_id, label })
}

fn parse_target(args: &[String], verb: &str) -> Result<Target, CliError> {
    match args {
        [flag, discord_id] if flag == "--discord-id" => {
            let discord_id = discord_id.trim();
            if discord_id.is_empty() {
                return Err(CliError::Usage("`--discord-id` cannot be empty".to_owned()));
            }
            Ok(Target::DiscordId(discord_id.to_owned()))
        }
        [token_id] => {
            let id = Uuid::parse_str(token_id).map_err(|_| {
                CliError::Usage(format!(
                    "`{verb}` expects a token UUID or `--discord-id <DISCORD_ID>`"
                ))
            })?;
            Ok(Target::TokenId(id))
        }
        _ => Err(CliError::Usage(format!(
            "`{verb}` expects `<TOKEN_UUID>` or `--discord-id <DISCORD_ID>`"
        ))),
    }
}

async fn resolve_user(db: &PgPool, discord_id: &str) -> Result<(Uuid, String), CliError> {
    let row = sqlx::query!(
        "SELECT id, username FROM users WHERE discord_id = $1",
        discord_id,
    )
    .fetch_optional(db)
    .await?
    .ok_or_else(|| {
        CliError::NotFound(format!(
            "no user found with discord_id `{discord_id}` (they must sign in via Discord at least once)"
        ))
    })?;
    Ok((row.id, row.username))
}

async fn add(db: &PgPool, discord_id: &str, label: &str) -> Result<CreatedToken, CliError> {
    let (user_id, username) = resolve_user(db, discord_id).await?;
    let id = Uuid::new_v4();
    let mut bytes = [0_u8; 32];
    rand::fill(&mut bytes);
    let raw_token = format!("{TOKEN_PREFIX}{}", URL_SAFE_NO_PAD.encode(bytes));
    let token_hash = hash_token(&raw_token);

    sqlx::query!(
        "INSERT INTO admin_tokens (id, user_id, label, token_hash)
         VALUES ($1, $2, $3, $4)",
        id,
        user_id,
        label,
        token_hash,
    )
    .execute(db)
    .await?;

    Ok(CreatedToken {
        id,
        user_id,
        discord_id: discord_id.to_owned(),
        username,
        label: label.to_owned(),
        raw_token,
    })
}

async fn list(db: &PgPool) -> Result<Vec<TokenRecord>, CliError> {
    // Deliberately exclude `token_hash`: `disblock_token_admin` has no SELECT privilege on it.
    let rows = sqlx::query_as!(
        TokenRecord,
        r#"SELECT t.id, u.discord_id, u.username, t.label,
                  t.created_at, t.last_used_at, t.revoked_at
           FROM admin_tokens t
           JOIN users u ON u.id = t.user_id
           ORDER BY t.created_at DESC"#,
    )
    .fetch_all(db)
    .await?;
    Ok(rows)
}

async fn revoke(db: &PgPool, target: &Target) -> Result<usize, CliError> {
    let ids = match target {
        Target::TokenId(id) => {
            sqlx::query_scalar!(
                "UPDATE admin_tokens SET revoked_at = now()
                 WHERE id = $1 AND revoked_at IS NULL
                 RETURNING id",
                id,
            )
            .fetch_all(db)
            .await?
        }
        Target::DiscordId(discord_id) => {
            let (user_id, _) = resolve_user(db, discord_id).await?;
            sqlx::query_scalar!(
                "UPDATE admin_tokens SET revoked_at = now()
                 WHERE user_id = $1 AND revoked_at IS NULL
                 RETURNING id",
                user_id,
            )
            .fetch_all(db)
            .await?
        }
    };
    if ids.is_empty() {
        return Err(CliError::NotFound(
            "no active admin token matched the target".to_owned(),
        ));
    }
    Ok(ids.len())
}

async fn delete(db: &PgPool, target: &Target) -> Result<usize, CliError> {
    let ids = match target {
        Target::TokenId(id) => {
            sqlx::query_scalar!("DELETE FROM admin_tokens WHERE id = $1 RETURNING id", id,)
                .fetch_all(db)
                .await?
        }
        Target::DiscordId(discord_id) => {
            let (user_id, _) = resolve_user(db, discord_id).await?;
            sqlx::query_scalar!(
                "DELETE FROM admin_tokens WHERE user_id = $1 RETURNING id",
                user_id,
            )
            .fetch_all(db)
            .await?
        }
    };
    if ids.is_empty() {
        return Err(CliError::NotFound(
            "no admin token matched the target".to_owned(),
        ));
    }
    Ok(ids.len())
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use sqlx::postgres::PgConnectOptions;
    use sqlx::postgres::PgPoolOptions;
    use sqlx::{ConnectOptions as _, PgPool};
    use uuid::Uuid;

    use super::{Command, Target, add, delete, list, parse_args, revoke};

    #[test]
    fn parses_cli_subcommands() {
        let s = |items: &[&str]| {
            items
                .iter()
                .map(|item| (*item).to_owned())
                .collect::<Vec<_>>()
        };
        assert_eq!(parse_args(&s(&[])).expect("help"), Command::Help);
        assert_eq!(
            parse_args(&s(&["add", "--discord-id", "123", "--label", "laptop"])).expect("add"),
            Command::Add {
                discord_id: "123".to_owned(),
                label: "laptop".to_owned(),
            }
        );
        assert_eq!(parse_args(&s(&["list"])).expect("list"), Command::List);
        let id = Uuid::new_v4();
        assert_eq!(
            parse_args(&s(&["revoke", &id.to_string()])).expect("revoke id"),
            Command::Revoke(Target::TokenId(id))
        );
        assert_eq!(
            parse_args(&s(&["delete", "--discord-id", "123"])).expect("delete discord"),
            Command::Delete(Target::DiscordId("123".to_owned()))
        );
        assert!(parse_args(&s(&["add"])).is_err());
        assert!(parse_args(&s(&["revoke", "not-a-uuid"])).is_err());
    }

    async fn insert_user(db: &PgPool, discord_id: &str, username: &str) -> Uuid {
        let id = Uuid::new_v4();
        sqlx::query!(
            "INSERT INTO users (id, discord_id, username) VALUES ($1, $2, $3)",
            id,
            discord_id,
            username,
        )
        .execute(db)
        .await
        .expect("insert user");
        id
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn manages_per_user_token_lifecycle(db: PgPool) {
        let alice = insert_user(&db, "111", "alice").await;
        let bob = insert_user(&db, "222", "bob").await;

        assert!(add(&db, "999", "missing").await.is_err());

        let alice_tok = add(&db, "111", "macbook").await.expect("add alice");
        let bob_tok = add(&db, "222", "desktop").await.expect("add bob");
        assert_eq!(alice_tok.user_id, alice);
        assert_eq!(bob_tok.user_id, bob);
        assert!(alice_tok.raw_token.starts_with("disblock_adm_"));
        assert_ne!(alice_tok.raw_token, bob_tok.raw_token);

        let all = list(&db).await.expect("list");
        assert_eq!(all.len(), 2);
        assert!(all.iter().all(|row| row.revoked_at.is_none()));

        assert_eq!(
            revoke(&db, &Target::TokenId(alice_tok.id))
                .await
                .expect("revoke"),
            1
        );
        // Revoking an already-revoked token reports none active.
        assert!(revoke(&db, &Target::TokenId(alice_tok.id)).await.is_err());

        assert_eq!(
            delete(&db, &Target::DiscordId("222".to_owned()))
                .await
                .expect("delete bob"),
            1
        );
        let remaining = list(&db).await.expect("list remaining");
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].id, alice_tok.id);
        assert!(remaining[0].revoked_at.is_some());
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn enforces_least_privilege_on_app_and_cli_roles(db: PgPool) {
        let _alice = insert_user(&db, "111", "alice").await;

        let suffix = Uuid::new_v4().simple().to_string();
        let app_role = format!("test_app_{suffix}");
        let cli_role = format!("test_cli_{suffix}");
        let password = "test_role_password_32chars_minimum";

        let base_url = std::env::var("DATABASE_URL").expect("DATABASE_URL");
        let db_name: String = sqlx::query_scalar!(r#"SELECT current_database() AS "name!""#)
            .fetch_one(&db)
            .await
            .expect("db name");

        let setup_sql = format!(
            r#"
            CREATE ROLE {app_role} LOGIN PASSWORD '{password}';
            CREATE ROLE {cli_role} LOGIN PASSWORD '{password}';
            GRANT CONNECT ON DATABASE "{db_name}" TO {app_role}, {cli_role};
            GRANT USAGE ON SCHEMA public TO {app_role}, {cli_role};
            GRANT SELECT ON TABLE users TO {app_role};
            GRANT SELECT ON TABLE admin_tokens TO {app_role};
            GRANT UPDATE (last_used_at) ON TABLE admin_tokens TO {app_role};
            GRANT SELECT (id, discord_id, username) ON TABLE users TO {cli_role};
            GRANT SELECT (id, user_id, label, created_at, last_used_at, revoked_at)
                ON TABLE admin_tokens TO {cli_role};
            GRANT INSERT (id, user_id, label, token_hash)
                ON TABLE admin_tokens TO {cli_role};
            GRANT UPDATE (revoked_at) ON TABLE admin_tokens TO {cli_role};
            GRANT DELETE ON TABLE admin_tokens TO {cli_role};
            "#
        );
        sqlx::raw_sql(sqlx::AssertSqlSafe(setup_sql))
            .execute(&db)
            .await
            .expect("create test roles");

        let connect_as = |role: &str| {
            let mut opts: PgConnectOptions = base_url.parse().expect("parse base url");
            opts = opts
                .username(role)
                .password(password)
                .database(&db_name)
                .disable_statement_logging();
            PgPoolOptions::new()
                .max_connections(1)
                .acquire_timeout(Duration::from_secs(5))
                .connect_with(opts)
        };

        let app_db = connect_as(&app_role).await.expect("connect app role");
        let cli_db = connect_as(&cli_role).await.expect("connect cli role");

        // 1. CLI role can create, list, revoke, and delete tokens.
        let created = add(&cli_db, "111", "cli-test").await.expect("cli add");
        assert_eq!(list(&cli_db).await.expect("cli list").len(), 1);

        // 2. CLI role cannot read token_hash, cannot read unrelated tables, and cannot update user_id.
        assert!(
            sqlx::query!("SELECT token_hash FROM admin_tokens")
                .fetch_all(&cli_db)
                .await
                .is_err(),
            "CLI role must not read token_hash"
        );
        assert!(
            sqlx::query!("SELECT id FROM bots")
                .fetch_all(&cli_db)
                .await
                .is_err(),
            "CLI role must not read bots"
        );
        assert!(
            sqlx::query!("SELECT user_id FROM sessions")
                .fetch_all(&cli_db)
                .await
                .is_err(),
            "CLI role must not read sessions"
        );
        assert!(
            sqlx::query!("UPDATE admin_tokens SET label = 'hacked'")
                .execute(&cli_db)
                .await
                .is_err(),
            "CLI role must not update label"
        );

        // 3. App role can verify and stamp last_used_at, but cannot insert, revoke, or delete.
        let found: i64 = sqlx::query_scalar!(
            r#"SELECT count(*) AS "count!" FROM admin_tokens WHERE id = $1 AND revoked_at IS NULL"#,
            created.id
        )
        .fetch_one(&app_db)
        .await
        .expect("app select");
        assert_eq!(found, 1);

        sqlx::query!(
            "UPDATE admin_tokens SET last_used_at = now() WHERE id = $1",
            created.id
        )
        .execute(&app_db)
        .await
        .expect("app stamp last_used_at");

        assert!(
            sqlx::query!(
                "INSERT INTO admin_tokens (id, user_id, label, token_hash)
                 VALUES ($1, $2, 'x', '\\x00')",
                Uuid::new_v4(),
                created.user_id
            )
            .execute(&app_db)
            .await
            .is_err(),
            "App role must not insert admin tokens"
        );
        assert!(
            sqlx::query!(
                "UPDATE admin_tokens SET revoked_at = now() WHERE id = $1",
                created.id
            )
            .execute(&app_db)
            .await
            .is_err(),
            "App role must not revoke admin tokens"
        );
        assert!(
            sqlx::query!("DELETE FROM admin_tokens WHERE id = $1", created.id)
                .execute(&app_db)
                .await
                .is_err(),
            "App role must not delete admin tokens"
        );

        // 4. CLI role can revoke and delete cleanly.
        assert_eq!(
            revoke(&cli_db, &Target::TokenId(created.id))
                .await
                .expect("cli revoke"),
            1
        );
        assert_eq!(
            delete(&cli_db, &Target::TokenId(created.id))
                .await
                .expect("cli delete"),
            1
        );

        app_db.close().await;
        cli_db.close().await;

        let teardown = format!(
            r#"
            REVOKE ALL ON DATABASE "{db_name}" FROM {app_role}, {cli_role};
            REVOKE ALL ON SCHEMA public FROM {app_role}, {cli_role};
            REVOKE ALL ON ALL TABLES IN SCHEMA public FROM {app_role}, {cli_role};
            DROP ROLE {app_role};
            DROP ROLE {cli_role};
            "#
        );
        sqlx::raw_sql(sqlx::AssertSqlSafe(teardown))
            .execute(&db)
            .await
            .expect("drop test roles");
    }
}
