//! Execution history, written to Postgres in batches so a busy bot costs one
//! insert per batch instead of one per event.

use std::time::Duration;

use disblock_program::Bilingual;
use sqlx::PgPool;
use sqlx::types::Json;
use tokio::sync::mpsc;
use tokio::task::JoinHandle;
use uuid::Uuid;

use crate::trace::Step;
use disblock_core::signals;

const CHANNEL_CAPACITY: usize = 10_000;
const BATCH_SIZE: usize = 500;
/// Pause after each flush, so bursts are grouped into a single insert.
const COALESCE_DELAY: Duration = Duration::from_millis(250);

#[derive(Debug)]
pub struct Record {
    pub bot_id: Uuid,
    /// The environment whose runtime ran the flow.
    pub environment_id: Uuid,
    /// The Discord server it happened in, if any.
    pub guild_id: Option<u64>,
    pub trigger: String,
    pub error: Option<Bilingual>,
    pub duration: Duration,
    /// What it did, in the order it started.
    pub steps: Vec<Step>,
}

#[derive(Clone)]
pub struct ExecutionLog {
    tx: mpsc::Sender<Record>,
}

impl ExecutionLog {
    /// Start the writer. It stops once every `ExecutionLog` clone is dropped
    /// and the remaining records are flushed.
    pub fn spawn(db: PgPool) -> (Self, JoinHandle<()>) {
        let (tx, rx) = mpsc::channel(CHANNEL_CAPACITY);
        (Self { tx }, tokio::spawn(write(db, rx)))
    }

    pub fn record(&self, record: Record) {
        report_metrics(&record);
        if let Err(error) = self.tx.try_send(record) {
            tracing::warn!(%error, "execution log is full, dropping a record");
        }
    }
}

/// Trigger kind, without the user-chosen names, so metrics stay low cardinality.
fn trigger_kind(trigger: &str) -> &'static str {
    match trigger {
        t if t.starts_with('/') => "slash_command",
        t if t.starts_with("suggestions") => "autocomplete",
        t if t.starts_with("message") => "message",
        t if t.starts_with("member join") => "member_join",
        t if t.starts_with("member leave") => "member_leave",
        t if t.starts_with("reaction") => "reaction",
        t if t.starts_with("button") => "button",
        t if t.starts_with("select") => "select_menu",
        t if t.starts_with("every") || t.starts_with("at ") || t.starts_with("schedule") => {
            "schedule"
        }
        _ => "other",
    }
}

fn report_metrics(record: &Record) {
    let kind = trigger_kind(&record.trigger);
    let outcome = if record.error.is_none() {
        "success"
    } else {
        "error"
    };
    sentry::metrics::counter("bot.executions", 1)
        .attribute("trigger.kind", kind)
        .attribute("outcome", outcome)
        .capture();
    sentry::metrics::distribution(
        "bot.execution.duration",
        record.duration.as_secs_f64() * 1000.0,
    )
    .unit(sentry::protocol::Unit::Millisecond)
    .attribute("trigger.kind", kind)
    .attribute("outcome", outcome)
    .capture();
}

async fn write(db: PgPool, mut rx: mpsc::Receiver<Record>) {
    let mut batch = Vec::with_capacity(BATCH_SIZE);
    while rx.recv_many(&mut batch, BATCH_SIZE).await > 0 {
        match flush(&db, &batch).await {
            Ok(()) if batch.iter().any(|record| record.error.is_some()) => {
                signals::RUNS_FAILED.send();
            }
            Ok(()) => {}
            Err(error) => {
                tracing::error!(%error, count = batch.len(), "failed to write executions");
            }
        }
        batch.clear();
        tokio::time::sleep(COALESCE_DELAY).await;
    }
}

async fn flush(db: &PgPool, batch: &[Record]) -> Result<(), sqlx::Error> {
    let mut bot_ids = Vec::with_capacity(batch.len());
    let mut environment_ids = Vec::with_capacity(batch.len());
    let mut guild_ids = Vec::with_capacity(batch.len());
    let mut triggers = Vec::with_capacity(batch.len());
    let mut successes = Vec::with_capacity(batch.len());
    let mut errors = Vec::with_capacity(batch.len());
    let mut errors_fr = Vec::with_capacity(batch.len());
    let mut durations = Vec::with_capacity(batch.len());
    let mut steps = Vec::with_capacity(batch.len());
    let mut logged = Vec::with_capacity(batch.len());
    for record in batch {
        bot_ids.push(record.bot_id);
        environment_ids.push(record.environment_id);
        guild_ids.push(record.guild_id.map(u64::cast_signed));
        triggers.push(record.trigger.clone());
        successes.push(record.error.is_none());
        errors.push(record.error.as_ref().map(|error| error.en.clone()));
        errors_fr.push(record.error.as_ref().map(|error| error.fr.clone()));
        durations.push(i32::try_from(record.duration.as_millis()).unwrap_or(i32::MAX));
        steps.push((!record.steps.is_empty()).then_some(Json(&record.steps)));
        logged.push(record.steps.iter().any(Step::is_log_line));
    }

    // Records of an environment deleted in the meantime are skipped by the join.
    sqlx::query!(
        r#"INSERT INTO executions
               (bot_id, environment_id, trigger, success, error, error_fr, duration_ms, guild_id,
                steps, logged)
           SELECT r.bot_id, r.environment_id, r.trigger, r.success, r.error, r.error_fr,
                  r.duration_ms, r.guild_id, r.steps, r.logged
           FROM UNNEST($1::uuid[], $2::uuid[], $3::text[], $4::bool[], $5::text[], $6::text[],
                       $7::int4[], $8::int8[], $9::jsonb[], $10::bool[])
                AS r (bot_id, environment_id, trigger, success, error, error_fr, duration_ms,
                      guild_id, steps, logged)
           JOIN bot_environments e ON e.id = r.environment_id AND e.bot_id = r.bot_id"#,
        &bot_ids,
        &environment_ids,
        &triggers,
        &successes,
        &errors as &[Option<String>],
        &errors_fr as &[Option<String>],
        &durations,
        &guild_ids as &[Option<i64>],
        &steps as &[Option<Json<&Vec<Step>>>],
        &logged,
    )
    .execute(db)
    .await?;
    Ok(())
}
