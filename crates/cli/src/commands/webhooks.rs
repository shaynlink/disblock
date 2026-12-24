//! `disblock webhooks`: the addresses told what happens to a bot.

use serde::Deserialize;
use serde_json::{Map, Value, json};
use time::OffsetDateTime;
use uuid::Uuid;

use super::{Session, on_or_off, parse};
use crate::error::CliError;
use crate::output::{self, date, plain, table};
use crate::{WebhookArgs, WebhookCreateArgs, WebhookUpdateArgs, WebhooksCommand};

#[derive(Deserialize)]
struct Webhook {
    id: Uuid,
    url: String,
    events: Vec<String>,
    enabled: bool,
    over_limit: bool,
    #[serde(with = "time::serde::rfc3339::option")]
    gave_up_at: Option<OffsetDateTime>,
    #[serde(with = "time::serde::rfc3339::option")]
    failing_since: Option<OffsetDateTime>,
}

#[derive(Deserialize)]
struct WithSecret {
    id: Uuid,
    secret: String,
}

#[derive(Deserialize)]
struct Delivery {
    id: Uuid,
    event: String,
    status: String,
    attempts: i32,
    response_status: Option<i32>,
    error: Option<String>,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
}

fn state(webhook: &Webhook) -> String {
    if webhook.over_limit {
        return "past the plan's limit, receives nothing".to_owned();
    }
    match (webhook.gave_up_at, webhook.failing_since) {
        (Some(at), _) => format!("off, it kept failing ({})", date(at)),
        (None, Some(since)) if webhook.enabled => format!("failing since {}", date(since)),
        _ => on_or_off(webhook.enabled).to_owned(),
    }
}

impl Session<'_> {
    pub(super) async fn webhooks(&mut self, command: &WebhooksCommand) -> Result<(), CliError> {
        match command {
            WebhooksCommand::List(args) => self.list_webhooks(&args.bot).await,
            WebhooksCommand::Create(args) => self.create_webhook(args).await,
            WebhooksCommand::Update(args) => self.update_webhook(args).await,
            WebhooksCommand::Delete(args) => self.delete_webhook(args).await,
            WebhooksCommand::RenewSecret(args) => self.renew_webhook_secret(args).await,
            WebhooksCommand::Test(args) => self.test_webhook(args).await,
            WebhooksCommand::Deliveries(args) => self.webhook_deliveries(args).await,
            WebhooksCommand::Replay(args) => {
                self.replay_delivery(&args.webhook, args.delivery).await
            }
        }
    }

    async fn list_webhooks(&mut self, bot: &str) -> Result<(), CliError> {
        let id = self.bot_id(bot).await?;
        let answer = self.api.get(&["bots", &id, "webhooks"], &[]).await?;
        if self.json {
            return Ok(output::json(self.out, &answer)?);
        }
        let webhooks: Vec<Webhook> = parse(self.server, &answer)?;
        if webhooks.is_empty() {
            return Ok(writeln!(self.out, "No webhook")?);
        }
        let rows: Vec<_> = webhooks
            .into_iter()
            .map(|webhook| {
                [
                    webhook.id.to_string(),
                    state(&webhook),
                    webhook.events.join(","),
                    webhook.url,
                ]
            })
            .collect();
        Ok(table(
            self.out,
            ["ID", "STATE", "EVENTS", "ADDRESS"],
            &rows,
        )?)
    }

    async fn create_webhook(&mut self, args: &WebhookCreateArgs) -> Result<(), CliError> {
        let id = self.bot_id(&args.bot.bot).await?;
        let body = json!({ "url": args.address, "events": args.events });
        let answer = self.api.post(&["bots", &id, "webhooks"], &body).await?;
        self.show_secret(&answer, "Created")
    }

    async fn update_webhook(&mut self, args: &WebhookUpdateArgs) -> Result<(), CliError> {
        let bot = self.bot_id(&args.webhook.bot.bot).await?;
        let mut changes = Map::new();
        if let Some(address) = &args.address {
            changes.insert("url".to_owned(), json!(address));
        }
        if !args.events.is_empty() {
            changes.insert("events".to_owned(), json!(args.events));
        }
        if args.on || args.off {
            changes.insert("enabled".to_owned(), json!(args.on));
        }
        let webhook = args.webhook.webhook.to_string();
        let answer = self
            .api
            .patch(
                &["bots", &bot, "webhooks", &webhook],
                &Value::Object(changes),
            )
            .await?;
        if self.json {
            return Ok(output::json(self.out, &answer)?);
        }
        let webhook: Webhook = parse(self.server, &answer)?;
        writeln!(
            self.out,
            "{} is {}: {} to {}",
            webhook.id,
            state(&webhook),
            plain(&webhook.events.join(", ")),
            plain(&webhook.url),
        )?;
        Ok(())
    }

    async fn delete_webhook(&mut self, args: &WebhookArgs) -> Result<(), CliError> {
        let bot = self.bot_id(&args.bot.bot).await?;
        let webhook = args.webhook.to_string();
        self.api
            .delete(&["bots", &bot, "webhooks", &webhook])
            .await?;
        // A program reading JSON knows from the exit code.
        if !self.json {
            writeln!(self.out, "Deleted {webhook}")?;
        }
        Ok(())
    }

    async fn renew_webhook_secret(&mut self, args: &WebhookArgs) -> Result<(), CliError> {
        let answer = self.post_to_webhook(args, &["secret"]).await?;
        self.show_secret(&answer, "Renewed the secret of")
    }

    async fn test_webhook(&mut self, args: &WebhookArgs) -> Result<(), CliError> {
        let answer = self.post_to_webhook(args, &["test"]).await?;
        self.show_queued(&answer)
    }

    async fn replay_delivery(
        &mut self,
        webhook: &WebhookArgs,
        delivery: Uuid,
    ) -> Result<(), CliError> {
        let delivery = delivery.to_string();
        let answer = self
            .post_to_webhook(webhook, &["deliveries", &delivery, "replay"])
            .await?;
        self.show_queued(&answer)
    }

    async fn webhook_deliveries(&mut self, args: &WebhookArgs) -> Result<(), CliError> {
        let bot = self.bot_id(&args.bot.bot).await?;
        let webhook = args.webhook.to_string();
        let answer = self
            .api
            .get(&["bots", &bot, "webhooks", &webhook, "deliveries"], &[])
            .await?;
        if self.json {
            return Ok(output::json(self.out, &answer)?);
        }
        let deliveries: Vec<Delivery> = parse(self.server, &answer)?;
        if deliveries.is_empty() {
            return Ok(writeln!(self.out, "No delivery")?);
        }
        let rows: Vec<_> = deliveries
            .into_iter()
            .map(|delivery| {
                [
                    delivery.id.to_string(),
                    date(delivery.created_at),
                    delivery.event,
                    delivery.status,
                    delivery.attempts.to_string(),
                    delivery
                        .error
                        .or_else(|| {
                            delivery
                                .response_status
                                .map(|status| format!("the address answered {status}"))
                        })
                        .unwrap_or_default(),
                ]
            })
            .collect();
        Ok(table(
            self.out,
            ["ID", "CREATED", "EVENT", "STATUS", "ATTEMPTS", "ANSWER"],
            &rows,
        )?)
    }

    async fn post_to_webhook(
        &mut self,
        args: &WebhookArgs,
        action: &[&str],
    ) -> Result<Value, CliError> {
        let bot = self.bot_id(&args.bot.bot).await?;
        let webhook = args.webhook.to_string();
        let mut path = vec!["bots", &bot, "webhooks", &webhook];
        path.extend(action);
        self.api.post(&path, &json!({})).await
    }

    fn show_secret(&mut self, answer: &Value, done: &str) -> Result<(), CliError> {
        if self.json {
            return Ok(output::json(self.out, answer)?);
        }
        let webhook: WithSecret = parse(self.server, answer)?;
        writeln!(self.out, "{done} {}", webhook.id)?;
        writeln!(self.out, "Signing secret: {}", plain(&webhook.secret))?;
        eprintln!("Keep the secret now: it is not shown again.");
        Ok(())
    }

    fn show_queued(&mut self, answer: &Value) -> Result<(), CliError> {
        if self.json {
            return Ok(output::json(self.out, answer)?);
        }
        let delivery: Delivery = parse(self.server, answer)?;
        writeln!(
            self.out,
            "{} {} leaves within seconds: `disblock webhooks deliveries` shows the answer",
            plain(&delivery.event),
            delivery.id,
        )?;
        Ok(())
    }
}
