//! The account's data export: one JSON document, written to the response as it
//! is read, a page of rows at a time. Neither the server nor Postgres holds a
//! whole execution history at once, and no query runs long.
//!
//! Deliberately excludes encrypted bot tokens and reusable secrets: they are
//! credentials, never returned to browsers, and cannot be safely exported.

use axum::body::{Body, Bytes};
use axum::extract::State;
use axum::http::{HeaderValue, header};
use axum::response::{IntoResponse, Response};
use serde_json::{Map, Value};
use sqlx::PgPool;
use sqlx::types::Json;
use time::OffsetDateTime;
use tokio::sync::mpsc;
use tokio_stream::wrappers::ReceiverStream;
use uuid::Uuid;

use crate::AppState;
use crate::auth::CurrentUser;
use crate::media;
use disblock_core::error::ApiError;
use disblock_core::storage::ObjectStorage;

/// Rows read per query.
const PAGE: i64 = 1_000;
/// Bytes gathered before they are handed to the response.
const CHUNK: usize = 64 * 1024;
/// Chunks waiting for a slow client before reading pauses.
const BUFFERED_CHUNKS: usize = 4;

/// Why the export stopped before its end.
enum Stopped {
    /// The client went away: there is no one left to write to.
    Closed,
    Database(sqlx::Error),
}

impl From<sqlx::Error> for Stopped {
    fn from(error: sqlx::Error) -> Self {
        Self::Database(error)
    }
}

/// The response body, gathered into chunks.
struct Writer {
    sender: mpsc::Sender<Result<Bytes, sqlx::Error>>,
    buffer: Vec<u8>,
}

impl Writer {
    async fn raw(&mut self, text: &str) -> Result<(), Stopped> {
        self.buffer.extend_from_slice(text.as_bytes());
        self.flush_full().await
    }

    async fn value(&mut self, value: &Value) -> Result<(), Stopped> {
        self.buffer.extend_from_slice(value.to_string().as_bytes());
        self.flush_full().await
    }

    /// Write `{` and `fields`, each followed by a comma, so more fields can
    /// follow.
    async fn open_object(&mut self, fields: &Map<String, Value>) -> Result<(), Stopped> {
        self.buffer.push(b'{');
        for (name, value) in fields {
            self.buffer
                .extend_from_slice(Value::from(name.as_str()).to_string().as_bytes());
            self.buffer.push(b':');
            self.buffer.extend_from_slice(value.to_string().as_bytes());
            self.buffer.push(b',');
        }
        self.flush_full().await
    }

    async fn flush_full(&mut self) -> Result<(), Stopped> {
        if self.buffer.len() >= CHUNK {
            self.flush().await?;
        }
        Ok(())
    }

    async fn flush(&mut self) -> Result<(), Stopped> {
        if self.buffer.is_empty() {
            return Ok(());
        }
        let chunk = Bytes::from(std::mem::take(&mut self.buffer));
        self.sender
            .send(Ok(chunk))
            .await
            .map_err(|_| Stopped::Closed)
    }
}

pub async fn export_account(
    State(state): State<AppState>,
    user: CurrentUser,
) -> Result<Response, ApiError> {
    // Read before answering, so a failure here is still an error status.
    let head = head(&state.db, user.id).await?;
    let (sender, receiver) = mpsc::channel(BUFFERED_CHUNKS);
    tokio::spawn(async move {
        let mut writer = Writer {
            sender,
            buffer: Vec::with_capacity(CHUNK),
        };
        match write_export(
            &state.db,
            state.storage.as_ref(),
            user.id,
            &head,
            &mut writer,
        )
        .await
        {
            Ok(()) | Err(Stopped::Closed) => {}
            Err(Stopped::Database(error)) => {
                tracing::error!(user = %user.id, %error, "account export stopped");
                // Ends the response with an error: the download fails instead
                // of saving a truncated document.
                let _ = writer.sender.send(Err(error)).await;
            }
        }
    });
    let mut response = Body::from_stream(ReceiverStream::new(receiver)).into_response();
    let headers = response.headers_mut();
    headers.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/json"),
    );
    headers.insert(
        header::CONTENT_DISPOSITION,
        HeaderValue::from_static("attachment; filename=disblock-account-export.json"),
    );
    Ok(response)
}

/// The document's first fields: its format, when it was made, and the account.
async fn head(db: &PgPool, user_id: Uuid) -> Result<Map<String, Value>, sqlx::Error> {
    let head = sqlx::query_scalar!(
        r#"SELECT jsonb_build_object(
             'format', 'disblock-account-export-v1',
             'exported_at', now(),
             'account', jsonb_build_object(
                'discord_id', u.discord_id, 'username', u.username, 'avatar', u.avatar,
                'created_at', u.created_at, 'updated_at', u.updated_at
             )
           ) AS "head!: Json<Map<String, Value>>" FROM users u WHERE u.id = $1"#,
        user_id,
    )
    .fetch_one(db)
    .await?;
    Ok(head.0)
}

async fn write_export(
    db: &PgPool,
    storage: Option<&ObjectStorage>,
    user_id: Uuid,
    head: &Map<String, Value>,
    out: &mut Writer,
) -> Result<(), Stopped> {
    out.open_object(head).await?;
    out.raw(r#""bots":["#).await?;
    let bots = sqlx::query!(
        r#"SELECT b.id, jsonb_build_object(
             'id', b.id, 'application_id', b.application_id, 'name', b.name,
             'avatar', b.avatar, 'enabled', b.enabled, 'status', pe.status,
             'status_detail', pe.status_detail,
             'status_detail_fr', pe.status_detail_fr, 'workspace', b.workspace, 'draft', d.workspace,
             'program', pv.program,
             'monthly_credit_cap_cents', b.monthly_credit_cap_cents,
             'outgoing_webhooks', COALESCE((
               SELECT jsonb_agg(jsonb_build_object(
                 'url', w.url, 'events', w.events, 'enabled', w.enabled,
                 'created_at', w.created_at
               ) ORDER BY w.created_at, w.id)
               FROM outgoing_webhooks w WHERE w.bot_id = b.id
             ), '[]'),
             'created_at', b.created_at, 'updated_at', b.updated_at
           ) AS "bot!: Json<Map<String, Value>>"
           FROM bots b
           LEFT JOIN bot_environments pe ON pe.bot_id = b.id AND pe.slug = 'production'
           LEFT JOIN bot_versions pv ON pv.id = pe.deployed_version_id
           LEFT JOIN bot_drafts d ON d.bot_id = b.id
           WHERE b.owner_id = $1
           ORDER BY b.created_at, b.id"#,
        user_id,
    )
    .fetch_all(db)
    .await?;
    for (index, bot) in bots.iter().enumerate() {
        if index > 0 {
            out.raw(",").await?;
        }
        out.open_object(&bot.bot.0).await?;
        out.raw(r#""executions":["#).await?;
        write_executions(db, bot.id, out).await?;
        out.raw(r#"],"variables":["#).await?;
        write_variables(db, bot.id, out).await?;
        out.raw(r#"],"warnings":["#).await?;
        write_warnings(db, bot.id, out).await?;
        out.raw(r#"],"pending_interactions":["#).await?;
        write_pending_interactions(db, bot.id, out).await?;
        out.raw("]}").await?;
    }
    let balance = sqlx::query_scalar!(
        "SELECT balance_cents FROM credit_wallets WHERE user_id = $1",
        user_id,
    )
    .fetch_optional(db)
    .await?
    .unwrap_or(0);
    out.raw(&format!(
        r#"],"credits":{{"balance_cents":{balance},"ledger":["#
    ))
    .await?;
    write_ledger(db, user_id, out).await?;
    out.raw(r#"]},"api_access":"#).await?;
    out.value(&api_access(db, user_id).await?).await?;
    out.raw(r#","media":["#).await?;
    write_media(db, storage, user_id, out).await?;
    out.raw("]}").await?;
    out.flush().await
}

/// Nothing Disblock recorded predates the Unix epoch: the cursor of a first page.
const FIRST_TIME: OffsetDateTime = OffsetDateTime::UNIX_EPOCH;

async fn write_executions(db: &PgPool, bot_id: Uuid, out: &mut Writer) -> Result<(), Stopped> {
    let mut after = (FIRST_TIME, 0_i64);
    let mut first = true;
    loop {
        let page = sqlx::query!(
            r#"SELECT e.id, e.created_at, jsonb_build_object(
                 'environment', env.slug, 'guild_id', e.guild_id, 'trigger', e.trigger, 'success', e.success,
                 'error', e.error, 'error_fr', e.error_fr, 'duration_ms', e.duration_ms, 'steps', e.steps,
                 'created_at', e.created_at
               ) AS "row!"
               FROM executions e
               JOIN bot_environments env ON env.id = e.environment_id
               WHERE e.bot_id = $1 AND (e.created_at, e.id) > ($2, $3)
               ORDER BY e.created_at, e.id
               LIMIT $4"#,
            bot_id,
            after.0,
            after.1,
            PAGE,
        )
        .fetch_all(db)
        .await?;
        for row in &page {
            write_item(out, &mut first, &row.row).await?;
        }
        match page.last() {
            Some(last) if is_full(page.len()) => after = (last.created_at, last.id),
            _ => return Ok(()),
        }
    }
}

async fn write_variables(db: &PgPool, bot_id: Uuid, out: &mut Writer) -> Result<(), Stopped> {
    let mut after = (
        String::new(),
        i64::MIN,
        i64::MIN,
        String::new(),
        String::new(),
    );
    let mut first = true;
    loop {
        let page = sqlx::query!(
            r#"SELECT env.slug, v.guild_id, v.user_id, v.scope, v.name, jsonb_build_object(
                 'environment', env.slug, 'guild_id', v.guild_id, 'user_id', v.user_id,
                 'scope', v.scope, 'name', v.name, 'value', v.value,
                 'expires_at', v.expires_at, 'updated_at', v.updated_at
               ) AS "row!"
               FROM bot_variables v
               JOIN bot_environments env ON env.id = v.environment_id
               WHERE env.bot_id = $1
                 AND (env.slug, v.guild_id, v.user_id, v.scope, v.name) > ($2, $3, $4, $5, $6)
               ORDER BY env.slug, v.guild_id, v.user_id, v.scope, v.name
               LIMIT $7"#,
            bot_id,
            after.0,
            after.1,
            after.2,
            after.3,
            after.4,
            PAGE,
        )
        .fetch_all(db)
        .await?;
        for row in &page {
            write_item(out, &mut first, &row.row).await?;
        }
        let full = is_full(page.len());
        match page.into_iter().last() {
            Some(last) if full => {
                after = (
                    last.slug,
                    last.guild_id,
                    last.user_id,
                    last.scope,
                    last.name,
                );
            }
            _ => return Ok(()),
        }
    }
}

/// The warnings given through the bot. `json_build_object` keeps the texts that `jsonb`
/// refuses.
async fn write_warnings(db: &PgPool, bot_id: Uuid, out: &mut Writer) -> Result<(), Stopped> {
    let mut after = (Uuid::nil(), i64::MIN, i64::MIN, 0);
    let mut first = true;
    loop {
        let page = sqlx::query!(
            r#"SELECT w.environment_id, w.guild_id, w.member_id, w.number, json_build_object(
                 'environment', env.slug, 'guild_id', w.guild_id, 'member_id', w.member_id,
                 'number', w.number, 'moderator_id', w.moderator_id, 'reason', w.reason,
                 'created_at', w.created_at
               ) AS "row!"
               FROM member_warnings w
               JOIN bot_environments env ON env.id = w.environment_id
               WHERE env.bot_id = $1
                 AND (w.environment_id, w.guild_id, w.member_id, w.number) > ($2, $3, $4, $5)
               ORDER BY w.environment_id, w.guild_id, w.member_id, w.number
               LIMIT $6"#,
            bot_id,
            after.0,
            after.1,
            after.2,
            after.3,
            PAGE,
        )
        .fetch_all(db)
        .await?;
        for row in &page {
            write_item(out, &mut first, &row.row).await?;
        }
        match page.last() {
            Some(last) if is_full(page.len()) => {
                after = (
                    last.environment_id,
                    last.guild_id,
                    last.member_id,
                    last.number,
                );
            }
            _ => return Ok(()),
        }
    }
}

/// What waits for a click. `json_build_object` keeps the texts that `jsonb` refuses.
async fn write_pending_interactions(
    db: &PgPool,
    bot_id: Uuid,
    out: &mut Writer,
) -> Result<(), Stopped> {
    let mut after = (FIRST_TIME, Uuid::nil());
    let mut first = true;
    loop {
        let page = sqlx::query!(
            r#"SELECT p.id, p.created_at, json_build_object(
                 'environment', env.slug, 'user_id', p.user_id, 'kind', p.kind,
                 'state', p.state, 'created_at', p.created_at, 'expires_at', p.expires_at
               ) AS "row!"
               FROM pending_interactions p
               JOIN bot_environments env ON env.id = p.environment_id
               WHERE env.bot_id = $1 AND p.expires_at > now()
                 AND (p.created_at, p.id) > ($2, $3)
               ORDER BY p.created_at, p.id
               LIMIT $4"#,
            bot_id,
            after.0,
            after.1,
            PAGE,
        )
        .fetch_all(db)
        .await?;
        for row in &page {
            write_item(out, &mut first, &row.row).await?;
        }
        match page.last() {
            Some(last) if is_full(page.len()) => after = (last.created_at, last.id),
            _ => return Ok(()),
        }
    }
}

async fn write_ledger(db: &PgPool, user_id: Uuid, out: &mut Writer) -> Result<(), Stopped> {
    let mut after = (FIRST_TIME, 0_i64);
    let mut first = true;
    loop {
        let page = sqlx::query!(
            r#"SELECT l.id, l.created_at, jsonb_build_object(
                 'delta_cents', l.delta_cents, 'reason', l.reason, 'bot_id', l.bot_id,
                 'executions', l.executions, 'created_at', l.created_at
               ) AS "row!"
               FROM credit_ledger l
               WHERE l.user_id = $1 AND (l.created_at, l.id) > ($2, $3)
               ORDER BY l.created_at, l.id
               LIMIT $4"#,
            user_id,
            after.0,
            after.1,
            PAGE,
        )
        .fetch_all(db)
        .await?;
        for row in &page {
            write_item(out, &mut first, &row.row).await?;
        }
        match page.last() {
            Some(last) if is_full(page.len()) => after = (last.created_at, last.id),
            _ => return Ok(()),
        }
    }
}

/// The account's personal tokens and the applications it authorized, without
/// anything that could open the API.
async fn api_access(db: &PgPool, user_id: Uuid) -> Result<Value, sqlx::Error> {
    sqlx::query_scalar!(
        r#"SELECT jsonb_build_object(
             'tokens', (
               SELECT COALESCE(jsonb_agg(jsonb_build_object(
                 'name', t.name, 'scopes', t.scopes, 'bot_ids', t.bot_ids,
                 'created_at', t.created_at, 'expires_at', t.expires_at,
                 'last_used_at', t.last_used_at
               ) ORDER BY t.created_at, t.id), '[]'::jsonb)
               FROM personal_access_tokens t WHERE t.user_id = $1
             ),
             'applications', (
               SELECT COALESCE(jsonb_agg(jsonb_build_object(
                 'client_id', c.id, 'name', c.name, 'scopes', g.scopes, 'bot_ids', g.bot_ids,
                 'created_at', g.created_at, 'last_used_at', g.last_used_at
               ) ORDER BY g.created_at, g.id), '[]'::jsonb)
               FROM oauth_grants g JOIN oauth_clients c ON c.id = g.client_id
               WHERE g.user_id = $1
             )
           ) AS "access!""#,
        user_id,
    )
    .fetch_one(db)
    .await
}

/// The images of each bot's Cloud: what they are, and where to download each file.
async fn write_media(
    db: &PgPool,
    storage: Option<&ObjectStorage>,
    user_id: Uuid,
    out: &mut Writer,
) -> Result<(), Stopped> {
    let mut after = (FIRST_TIME, Uuid::nil());
    let mut first = true;
    loop {
        let page = sqlx::query!(
            r#"SELECT m.id, m.bot_id, m.created_at, m.content_type, jsonb_build_object(
                 'id', m.id, 'bot_id', m.bot_id, 'name', m.name, 'content_type', m.content_type, 'bytes', m.bytes,
                 'width', m.width, 'height', m.height, 'sha256', encode(m.sha256, 'hex'),
                 'created_at', m.created_at
               ) AS "row!: Json<Map<String, Value>>"
               FROM media m JOIN bots b ON b.id = m.bot_id
               WHERE b.owner_id = $1 AND m.ready_at IS NOT NULL
                 AND (m.created_at, m.id) > ($2, $3)
               ORDER BY m.created_at, m.id
               LIMIT $4"#,
            user_id,
            after.0,
            after.1,
            PAGE,
        )
        .fetch_all(db)
        .await?;
        let full = is_full(page.len());
        let last = page.last().map(|last| (last.created_at, last.id));
        for image in page {
            let mut row = image.row.0;
            let url = storage.map(|storage| {
                media::export_url(storage, image.bot_id, image.id, &image.content_type)
            });
            row.insert("download_url".to_owned(), url.into());
            write_item(out, &mut first, &Value::Object(row)).await?;
        }
        match last {
            Some(last) if full => after = last,
            _ => return Ok(()),
        }
    }
}

/// Whether a page holds as many rows as asked for, so another may follow.
fn is_full(rows: usize) -> bool {
    i64::try_from(rows).is_ok_and(|rows| rows == PAGE)
}

/// One element of a JSON array, after a comma unless it is the first.
async fn write_item(out: &mut Writer, first: &mut bool, item: &Value) -> Result<(), Stopped> {
    if !std::mem::take(first) {
        out.raw(",").await?;
    }
    out.value(item).await
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The whole document `write_export` sends, read back from its channel.
    async fn exported(db: &PgPool, storage: Option<&ObjectStorage>, user_id: Uuid) -> Value {
        let head = head(db, user_id).await.expect("head");
        let (sender, mut receiver) = mpsc::channel::<Result<Bytes, sqlx::Error>>(BUFFERED_CHUNKS);
        let reader = tokio::spawn(async move {
            let mut document = Vec::new();
            while let Some(chunk) = receiver.recv().await {
                document.extend_from_slice(&chunk.expect("chunk"));
            }
            document
        });
        let mut writer = Writer {
            sender,
            buffer: Vec::new(),
        };
        assert!(
            write_export(db, storage, user_id, &head, &mut writer)
                .await
                .is_ok(),
            "the export completes"
        );
        drop(writer);
        serde_json::from_slice(&reader.await.expect("reader")).expect("one JSON document")
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn exports_every_row_across_pages(db: PgPool) {
        let user = Uuid::new_v4();
        let bot = Uuid::new_v4();
        let quiet = Uuid::new_v4();
        sqlx::query!(
            "INSERT INTO users (id, discord_id, username) VALUES ($1, '42', 'tester')",
            user,
        )
        .execute(&db)
        .await
        .expect("user");
        sqlx::query!(
            "INSERT INTO bots (id, owner_id, application_id, name, created_at)
             VALUES ($1, $3, '1', 'busy', now() - interval '1 day'), ($2, $3, '2', 'quiet', now())",
            bot,
            quiet,
            user,
        )
        .execute(&db)
        .await
        .expect("bots");
        let test = Uuid::new_v4();
        sqlx::query!(
            "INSERT INTO bot_environments (id, bot_id, slug, application_id, token_nonce, token_ciphertext)
             VALUES ($1, $1, 'production', '1', '\\x00', '\\x00'),
                    ($2, $2, 'production', '2', '\\x00', '\\x00'),
                    ($3, $1, 'test', '3', '\\x00', '\\x00')",
            bot,
            quiet,
            test,
        )
        .execute(&db)
        .await
        .expect("environments");
        // Two and a half pages, some sharing a timestamp across a page boundary.
        sqlx::query!(
            "INSERT INTO executions (bot_id, environment_id, trigger, success, duration_ms, created_at)
             SELECT $1, $1, 'run ' || n, true, n, timestamptz '2026-01-01' + (n / 3) * interval '1 second'
             FROM generate_series(1, 2500) AS n",
            bot,
        )
        .execute(&db)
        .await
        .expect("executions");
        sqlx::query!(
            "INSERT INTO bot_variables (environment_id, guild_id, user_id, scope, name, value)
             SELECT CASE WHEN n % 3 = 0 THEN $2::uuid ELSE $1::uuid END, n % 2, n, 'user', 'v' || n, to_jsonb(n)
             FROM generate_series(1, 1500) AS n",
            bot,
            test,
        )
        .execute(&db)
        .await
        .expect("variables");
        sqlx::query!(
            "INSERT INTO member_warnings
                 (environment_id, guild_id, member_id, number, moderator_id, reason)
             SELECT $1, 10, n % 3, n, 42, 'reason ' || n
             FROM generate_series(1, 1500) AS n",
            bot,
        )
        .execute(&db)
        .await
        .expect("warnings");
        sqlx::query!(
            r#"INSERT INTO pending_interactions (id, environment_id, user_id, kind, state, expires_at)
             SELECT gen_random_uuid(), $1, 42, 'pages', '{"title": "nul \u0000"}',
                    now() + (n * 2 - 3) * interval '1 minute'
             FROM generate_series(1, 2) AS n"#,
            bot,
        )
        .execute(&db)
        .await
        .expect("pending interactions");
        sqlx::query!(
            "INSERT INTO credit_wallets (user_id, balance_cents) VALUES ($1, 250)",
            user,
        )
        .execute(&db)
        .await
        .expect("wallet");
        sqlx::query!(
            "INSERT INTO credit_ledger (user_id, delta_cents, reason, bot_id, executions)
             VALUES ($1, -5, 'executions', $2, 500), ($1, -3, 'executions', $2, 300)",
            user,
            bot,
        )
        .execute(&db)
        .await
        .expect("ledger");
        sqlx::query!(
            "INSERT INTO personal_access_tokens (id, user_id, name, token_hash, hint, scopes)
             VALUES ($1, $1, 'CI', 'secret-hash', 'abcd', ARRAY['bots:read'])",
            user,
        )
        .execute(&db)
        .await
        .expect("token");
        sqlx::query!(
            "INSERT INTO oauth_clients (id, name, redirect_uris)
             VALUES ('app', 'Assistant', ARRAY['http://localhost/'])"
        )
        .execute(&db)
        .await
        .expect("application");
        sqlx::query!(
            "INSERT INTO oauth_grants (id, user_id, client_id, scopes, resource)
             VALUES ($1, $1, 'app', ARRAY['logs:read'], 'https://disblock.test/api/v1')",
            user,
        )
        .execute(&db)
        .await
        .expect("grant");

        disblock_core::test_support::outgoing_webhook(
            &db,
            bot,
            "https://example.com/hook",
            &[disblock_core::events::EventKind::RunsFailed],
        )
        .await;

        sqlx::query!(
            "INSERT INTO media (id, bot_id, name, content_type, bytes, width, height, sha256,
                                source_sha256, ready_at)
             VALUES ($1, $2, 'cat', 'image/webp', 10, 8, 9, sha256(''), sha256(''), now()),
                    ($2, $2, 'awaited', 'image/webp', 10, NULL, NULL, NULL, sha256('b'), NULL)",
            user,
            quiet,
        )
        .execute(&db)
        .await
        .expect("media");

        let (storage, _) = disblock_core::test_support::object_storage().await;
        let document = exported(&db, Some(&storage), user).await;
        let webhook = &document["bots"][0]["outgoing_webhooks"][0];
        assert_eq!(webhook["url"], "https://example.com/hook");
        assert_eq!(webhook["events"][0], "runs.failed");
        assert!(!document.to_string().contains("secret_ciphertext"));
        assert_eq!(
            document["bots"][1]["outgoing_webhooks"],
            Value::Array(Vec::new())
        );
        let access = &document["api_access"];
        assert_eq!(access["tokens"][0]["name"], "CI");
        assert_eq!(access["applications"][0]["name"], "Assistant");
        assert!(!document.to_string().contains("secret-hash"));
        assert_eq!(document["format"], "disblock-account-export-v1");
        assert_eq!(document["account"]["username"], "tester");
        let bots = document["bots"].as_array().expect("bots");
        assert_eq!(bots.len(), 2);
        assert_eq!(bots[0]["name"], "busy");
        let triggers: Vec<&str> = bots[0]["executions"]
            .as_array()
            .expect("executions")
            .iter()
            .map(|execution| execution["trigger"].as_str().expect("trigger"))
            .collect();
        let expected: Vec<String> = (1..=2500).map(|n| format!("run {n}")).collect();
        assert_eq!(triggers, expected, "every execution once, oldest first");
        let variables = bots[0]["variables"].as_array().expect("variables");
        assert_eq!(
            variables.len(),
            1500,
            "every variable of every environment once"
        );
        assert_eq!(
            variables
                .iter()
                .filter(|variable| variable["environment"] == "test")
                .count(),
            500
        );
        let warnings = bots[0]["warnings"].as_array().expect("warnings");
        assert_eq!(warnings.len(), 1500, "every warning once");
        assert_eq!(warnings[0]["reason"], "reason 3");
        assert_eq!(warnings[0]["moderator_id"], 42);
        assert_eq!(bots[1]["warnings"], Value::Array(Vec::new()));
        let pending = bots[0]["pending_interactions"].as_array().expect("pending");
        assert_eq!(pending.len(), 1, "the expired one is about to be deleted");
        assert_eq!(pending[0]["state"]["title"], "nul \0");
        assert_eq!(bots[1]["pending_interactions"], Value::Array(Vec::new()));
        assert_eq!(bots[1]["executions"], Value::Array(Vec::new()));
        assert_eq!(bots[1]["variables"], Value::Array(Vec::new()));
        assert_eq!(document["credits"]["balance_cents"], 250);
        assert_eq!(
            document["credits"]["ledger"]
                .as_array()
                .expect("ledger")
                .len(),
            2
        );
        let media = document["media"].as_array().expect("media");
        assert_eq!(media.len(), 1);
        assert_eq!(media[0]["name"], "cat");
        assert_eq!(media[0]["bot_id"], quiet.to_string());
        assert_eq!(
            (&media[0]["width"], &media[0]["height"]),
            (&8.into(), &9.into())
        );
        let url = media[0]["download_url"].as_str().expect("an address");
        assert!(url.contains(&format!("/images/media/{quiet}/{user}?")));
        assert!(url.contains("X-Amz-Expires=604800"));
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn exports_an_account_without_bots(db: PgPool) {
        let user = Uuid::new_v4();
        sqlx::query!(
            "INSERT INTO users (id, discord_id, username) VALUES ($1, '43', 'empty')",
            user,
        )
        .execute(&db)
        .await
        .expect("user");
        let document = exported(&db, None, user).await;
        assert_eq!(document["bots"], Value::Array(Vec::new()));
        assert_eq!(document["credits"]["balance_cents"], 0);
        assert_eq!(document["credits"]["ledger"], Value::Array(Vec::new()));
        assert_eq!(
            document["api_access"],
            serde_json::json!({ "tokens": [], "applications": [] })
        );
        assert_eq!(document["media"], Value::Array(Vec::new()));
    }
}
