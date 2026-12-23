mod webhooks;

use std::io::{Read as _, Write};
use std::path::Path;
use std::time::Duration;

use serde::Deserialize;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};
use time::OffsetDateTime;
use uuid::Uuid;

use crate::api::{self, Api};
use crate::credentials::{Credential, Store};
use crate::error::CliError;
use crate::output::{self, date, plain, table};
use crate::{
    Cli, Command, DeployArgs, Environment, LoginArgs, LogsArgs, PullArgs, PushArgs, StatsArgs,
    ValidateArgs, login,
};

/// The most runs the API gives at once.
const LOGS_PAGE: usize = 100;
const FOLLOW_INTERVAL: Duration = Duration::from_secs(5);

/// Read the fields the text output shows; the JSON output keeps the others.
fn parse<T: DeserializeOwned>(server: &str, value: &Value) -> Result<T, CliError> {
    T::deserialize(value).map_err(|_| CliError::UnexpectedAnswer(server.to_owned()))
}

pub async fn run(
    cli: Cli,
    environment: &Environment,
    out: &mut dyn Write,
) -> Result<bool, CliError> {
    let server = cli.url.as_str();
    match cli.command {
        Command::Login(args) => return sign_in(server, &args, environment, out).await,
        Command::Logout => return sign_out(server, environment, out).await,
        _ => {}
    }
    let mut session = Session {
        server,
        api: Api::connect(server, environment)?,
        json: cli.json,
        out,
    };
    match cli.command {
        Command::Login(_) | Command::Logout => {}
        Command::Whoami => session.whoami().await?,
        Command::Bots => session.bots().await?,
        Command::Status(args) => session.status(&args.bot).await?,
        Command::Versions(args) => session.versions(&args.bot).await?,
        Command::Pull(args) => session.pull(&args).await?,
        Command::Validate(args) => return session.validate(&args).await,
        Command::Push(args) => session.push(&args).await?,
        Command::Deploy(args) => session.deploy(&args).await?,
        Command::Promote(args) => session.promote(&args.bot).await?,
        Command::Logs(args) => session.logs(&args).await?,
        Command::Stats(args) => session.stats(&args).await?,
        Command::Webhooks(command) => session.webhooks(&command).await?,
    }
    Ok(true)
}

async fn sign_in(
    server: &str,
    args: &LoginArgs,
    environment: &Environment,
    out: &mut dyn Write,
) -> Result<bool, CliError> {
    let credential = if args.with_token {
        let token = (environment.read_token)().map_err(CliError::TokenInput)?;
        Credential::Personal {
            token: token.trim().to_owned(),
        }
    } else {
        login::sign_in(&api::http_client(server)?, server, |url| {
            eprintln!("Open this address to sign in:\n{url}");
            if !args.no_browser
                && let Err(error) = (environment.open_browser)(url)
            {
                eprintln!("The browser could not be opened: {error}");
            }
        })
        .await?
    };
    // Used once before it is kept: a mistyped token is refused here.
    let mut api = Api::with_credential(server, environment, credential.clone())?;
    let me: Me = parse(server, &api.get(&["me"], &[]).await?)?;
    Store::new(&environment.config_dir).set(server, credential)?;
    writeln!(out, "Signed in to {server} as {}", plain(&me.username))?;
    if environment.token.is_some() {
        eprintln!("DISBLOCK_TOKEN is set and will be used instead of this sign-in.");
    }
    Ok(true)
}

async fn sign_out(
    server: &str,
    environment: &Environment,
    out: &mut dyn Write,
) -> Result<bool, CliError> {
    let store = Store::new(&environment.config_dir);
    let credential = store.get(server)?;
    // Forgotten here first: it must work without a network too.
    store.remove(server)?;
    match credential {
        None => writeln!(out, "Not signed in to {server}")?,
        Some(Credential::Personal { .. }) => writeln!(
            out,
            "Signed out of {server}. The personal token still works: revoke it on your account page."
        )?,
        Some(Credential::Oauth { refresh_token, .. }) => {
            login::revoke(&api::http_client(server)?, server, &refresh_token).await?;
            writeln!(out, "Signed out of {server}")?;
        }
    }
    Ok(true)
}

#[derive(Deserialize)]
struct Me {
    username: String,
    scopes: Vec<String>,
    bot_ids: Option<Vec<Uuid>>,
}

#[derive(Deserialize)]
struct Bot {
    id: Uuid,
    name: String,
    enabled: bool,
}

#[derive(Deserialize)]
struct BotDetail {
    #[serde(flatten)]
    bot: Bot,
    plan: String,
    environments: Vec<EnvironmentStatus>,
}

#[derive(Deserialize)]
struct EnvironmentStatus {
    name: String,
    version: Option<i32>,
    status: String,
    status_detail: Option<String>,
    token_rejected: bool,
}

#[derive(Deserialize)]
struct Version {
    version: i32,
    summary: String,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
}

#[derive(Deserialize)]
struct Validation {
    valid: bool,
    errors: Vec<ProgramIssue>,
}

#[derive(Deserialize)]
struct ProgramIssue {
    message: String,
}

#[derive(Deserialize)]
struct LogsPage {
    runs: Vec<Value>,
    next: Option<i64>,
}

#[derive(Deserialize)]
struct Run {
    id: i64,
    trigger: String,
    success: bool,
    error: Option<String>,
    duration_ms: i32,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
}

#[derive(Deserialize)]
struct Stats {
    total_runs: i64,
    failed_runs: i64,
    error_rate: i32,
    avg_duration_ms: i32,
    by_trigger: Vec<TriggerStats>,
}

#[derive(Deserialize)]
struct TriggerStats {
    trigger: String,
    total_runs: i64,
    failed_runs: i64,
    avg_duration_ms: i32,
}

/// A command talking to the API and writing what it says.
struct Session<'a> {
    server: &'a str,
    api: Api<'a>,
    json: bool,
    out: &'a mut dyn Write,
}

impl Session<'_> {
    async fn whoami(&mut self) -> Result<(), CliError> {
        let answer = self.api.get(&["me"], &[]).await?;
        if self.json {
            return Ok(output::json(self.out, &answer)?);
        }
        let me: Me = parse(self.server, &answer)?;
        writeln!(self.out, "{} on {}", plain(&me.username), self.server)?;
        writeln!(self.out, "Permissions: {}", plain(&me.scopes.join(", ")))?;
        match me.bot_ids {
            None => writeln!(self.out, "Bots: all")?,
            Some(ids) => writeln!(self.out, "Bots: {} chosen", ids.len())?,
        }
        Ok(())
    }

    async fn bots(&mut self) -> Result<(), CliError> {
        let answer = self.api.get(&["bots"], &[]).await?;
        if self.json {
            return Ok(output::json(self.out, &answer)?);
        }
        let bots: Vec<Bot> = parse(self.server, &answer)?;
        if bots.is_empty() {
            return Ok(writeln!(self.out, "No bot")?);
        }
        let rows: Vec<_> = bots
            .into_iter()
            .map(|bot| {
                [
                    bot.id.to_string(),
                    on_or_off(bot.enabled).to_owned(),
                    bot.name,
                ]
            })
            .collect();
        Ok(table(self.out, ["ID", "STATE", "NAME"], &rows)?)
    }

    /// The ID of the bot named on the command line.
    async fn bot_id(&mut self, bot: &str) -> Result<String, CliError> {
        if let Ok(id) = bot.parse::<Uuid>() {
            return Ok(id.to_string());
        }
        let answer = self.api.get(&["bots"], &[]).await?;
        let bots: Vec<Bot> = parse(self.server, &answer)?;
        let wanted = bot.to_lowercase();
        let ids: Vec<String> = bots
            .into_iter()
            .filter(|candidate| candidate.name.to_lowercase() == wanted)
            .map(|candidate| candidate.id.to_string())
            .collect();
        match ids.as_slice() {
            [] => Err(CliError::UnknownBot(bot.to_owned())),
            [id] => Ok(id.clone()),
            _ => Err(CliError::AmbiguousBot {
                name: bot.to_owned(),
                ids: ids.join(", "),
            }),
        }
    }

    async fn status(&mut self, bot: &str) -> Result<(), CliError> {
        let id = self.bot_id(bot).await?;
        let answer = self.api.get(&["bots", &id], &[]).await?;
        if self.json {
            return Ok(output::json(self.out, &answer)?);
        }
        let detail: BotDetail = parse(self.server, &answer)?;
        writeln!(
            self.out,
            "{} ({}), plan {}, {}\n",
            plain(&detail.bot.name),
            detail.bot.id,
            plain(&detail.plan),
            on_or_off(detail.bot.enabled),
        )?;
        let rows: Vec<_> = detail
            .environments
            .into_iter()
            .map(|environment| {
                let detail = if environment.token_rejected {
                    "Discord refuses the bot token".to_owned()
                } else {
                    environment.status_detail.unwrap_or_default()
                };
                [
                    environment.name,
                    environment
                        .version
                        .map_or("-".to_owned(), |version| format!("v{version}")),
                    environment.status,
                    detail,
                ]
            })
            .collect();
        Ok(table(
            self.out,
            ["ENVIRONMENT", "VERSION", "STATUS", "DETAIL"],
            &rows,
        )?)
    }

    async fn versions(&mut self, bot: &str) -> Result<(), CliError> {
        let id = self.bot_id(bot).await?;
        let answer = self.api.get(&["bots", &id, "versions"], &[]).await?;
        if self.json {
            return Ok(output::json(self.out, &answer)?);
        }
        let versions: Vec<Version> = parse(self.server, &answer)?;
        if versions.is_empty() {
            return Ok(writeln!(self.out, "No version")?);
        }
        let rows: Vec<_> = versions
            .into_iter()
            .map(|version| {
                [
                    format!("v{}", version.version),
                    date(version.created_at),
                    version.summary,
                ]
            })
            .collect();
        Ok(table(self.out, ["VERSION", "SAVED", "SUMMARY"], &rows)?)
    }

    async fn pull(&mut self, args: &PullArgs) -> Result<(), CliError> {
        let id = self.bot_id(&args.bot.bot).await?;
        let answer = match args.version {
            Some(version) => {
                let version = version.to_string();
                self.api
                    .get(&["bots", &id, "versions", &version], &[])
                    .await?
            }
            None => {
                self.api
                    .get(
                        &["bots", &id, "program"],
                        &[("environment", args.env.clone())],
                    )
                    .await?
            }
        };
        let Some(path) = &args.output else {
            return Ok(output::json(self.out, &answer)?);
        };
        write_document(path, &answer)?;
        let version: Version = parse(self.server, &answer)?;
        eprintln!("Wrote v{} to {}", version.version, path.display());
        Ok(())
    }

    async fn validate(&mut self, args: &ValidateArgs) -> Result<bool, CliError> {
        let document = read_program(&args.file)?;
        let id = self.bot_id(&args.bot.bot).await?;
        let answer = self.api.post(&["bots", &id, "validate"], &document).await?;
        let result: Validation = parse(self.server, &answer)?;
        if self.json {
            output::json(self.out, &answer)?;
        } else if result.valid {
            writeln!(self.out, "The program is valid")?;
        } else {
            for issue in &result.errors {
                writeln!(self.out, "{}", plain(&issue.message))?;
            }
        }
        Ok(result.valid)
    }

    async fn push(&mut self, args: &PushArgs) -> Result<(), CliError> {
        let mut document = read_program(&args.file)?;
        let pulled = document["version"].clone();
        document["base_version"] = match args.base {
            Some(base) => json!(base),
            None if pulled.is_i64() => pulled.clone(),
            None => return Err(CliError::NoBase(args.file.clone())),
        };
        let id = self.bot_id(&args.bot.bot).await?;
        let answer = self
            .api
            .post(&["bots", &id, "versions"], &document)
            .await
            .map_err(|error| match error {
                CliError::Api {
                    code: Some(code),
                    message,
                    ..
                } if code == "version_conflict" => CliError::Outdated(message),
                error => error,
            })?;
        let saved: Version = parse(self.server, &answer)?;
        // The next push starts from this version. A file that never named one
        // stays as its author wrote it.
        if pulled.is_i64() && args.file != Path::new("-") {
            for field in ["version", "summary", "created_at"] {
                document[field] = answer[field].clone();
            }
            if let Some(fields) = document.as_object_mut() {
                fields.remove("base_version");
            }
            write_document(&args.file, &document)?;
        }
        if self.json {
            return Ok(output::json(self.out, &answer)?);
        }
        writeln!(self.out, "Saved v{}, not online yet", saved.version)?;
        Ok(())
    }

    async fn deploy(&mut self, args: &DeployArgs) -> Result<(), CliError> {
        let id = self.bot_id(&args.bot.bot).await?;
        self.put_online(&id, args.version, &args.env).await
    }

    async fn promote(&mut self, bot: &str) -> Result<(), CliError> {
        let id = self.bot_id(bot).await?;
        let detail: BotDetail = parse(self.server, &self.api.get(&["bots", &id], &[]).await?)?;
        let version = detail
            .environments
            .iter()
            .find(|environment| environment.name == "test")
            .and_then(|environment| environment.version)
            .ok_or(CliError::NothingToPromote)?;
        self.put_online(&id, version, "production").await
    }

    async fn put_online(
        &mut self,
        id: &str,
        version: i32,
        environment: &str,
    ) -> Result<(), CliError> {
        let answer = self
            .api
            .post(
                &["bots", id, "environments", environment, "deployments"],
                &json!({ "version": version }),
            )
            .await?;
        if self.json {
            return Ok(output::json(self.out, &answer)?);
        }
        let online: EnvironmentStatus = parse(self.server, &answer)?;
        writeln!(
            self.out,
            "v{version} is deployed in {} ({})",
            plain(&online.name),
            plain(&online.status),
        )?;
        Ok(())
    }

    async fn logs(&mut self, args: &LogsArgs) -> Result<(), CliError> {
        let id = self.bot_id(&args.bot.bot).await?;
        let mut runs = self.runs(&id, args, usize::from(args.limit), None).await?;
        runs.reverse();
        self.show_runs(&runs)?;
        if !args.follow {
            if runs.is_empty() && !self.json {
                writeln!(self.out, "No run")?;
            }
            return Ok(());
        }
        let mut last = runs.iter().map(|(run, _)| run.id).max().unwrap_or(0);
        loop {
            self.out.flush()?;
            tokio::time::sleep(FOLLOW_INTERVAL).await;
            let mut runs = self
                .runs(
                    &id,
                    args,
                    usize::from(args.limit).max(LOGS_PAGE),
                    Some(last),
                )
                .await?;
            runs.reverse();
            self.show_runs(&runs)?;
            last = runs.iter().map(|(run, _)| run.id).max().unwrap_or(last);
        }
    }

    /// Up to `limit` runs, latest first, stopping at those already shown.
    async fn runs(
        &mut self,
        id: &str,
        args: &LogsArgs,
        limit: usize,
        shown: Option<i64>,
    ) -> Result<Vec<(Run, Value)>, CliError> {
        let mut runs = Vec::new();
        let mut before = None;
        loop {
            let page_size = (limit - runs.len()).min(LOGS_PAGE);
            let mut query = vec![
                ("environment", args.env.clone()),
                ("limit", page_size.to_string()),
            ];
            if args.failed {
                query.push(("success", "false".to_owned()));
            }
            if let Some(before) = before {
                query.push(("before", i64::to_string(&before)));
            }
            let answer = self.api.get(&["bots", id, "logs"], &query).await?;
            let page: LogsPage = parse(self.server, &answer)?;
            let mut reached = false;
            for value in page.runs {
                let run: Run = parse(self.server, &value)?;
                if shown.is_some_and(|shown| run.id <= shown) {
                    reached = true;
                } else {
                    runs.push((run, value));
                }
            }
            before = page.next;
            if reached || before.is_none() || runs.len() >= limit {
                return Ok(runs);
            }
        }
    }

    /// One line per run, in both forms, so that `--follow` can be piped.
    fn show_runs(&mut self, runs: &[(Run, Value)]) -> Result<(), CliError> {
        for (run, value) in runs {
            if self.json {
                writeln!(self.out, "{value}")?;
                continue;
            }
            let outcome = if run.success { "ok    " } else { "FAILED" };
            write!(
                self.out,
                "{}  {outcome}  {:>6} ms  {}",
                date(run.created_at),
                run.duration_ms,
                plain(&run.trigger),
            )?;
            match &run.error {
                Some(error) => writeln!(self.out, ": {}", plain(error))?,
                None => writeln!(self.out)?,
            }
        }
        Ok(())
    }

    async fn stats(&mut self, args: &StatsArgs) -> Result<(), CliError> {
        let id = self.bot_id(&args.bot.bot).await?;
        let answer = self
            .api
            .get(
                &["bots", &id, "stats"],
                &[
                    ("environment", args.env.clone()),
                    ("days", args.days.to_string()),
                ],
            )
            .await?;
        if self.json {
            return Ok(output::json(self.out, &answer)?);
        }
        let stats: Stats = parse(self.server, &answer)?;
        writeln!(
            self.out,
            "{} runs in {} days, {} failed ({} %), {} ms on average",
            stats.total_runs, args.days, stats.failed_runs, stats.error_rate, stats.avg_duration_ms,
        )?;
        if stats.by_trigger.is_empty() {
            return Ok(());
        }
        writeln!(self.out)?;
        let rows: Vec<_> = stats
            .by_trigger
            .into_iter()
            .map(|row| {
                [
                    row.total_runs.to_string(),
                    row.failed_runs.to_string(),
                    row.avg_duration_ms.to_string(),
                    row.trigger,
                ]
            })
            .collect();
        Ok(table(
            self.out,
            ["RUNS", "FAILED", "AVG MS", "TRIGGER"],
            &rows,
        )?)
    }
}

const fn on_or_off(enabled: bool) -> &'static str {
    if enabled { "on" } else { "off" }
}

fn write_document(path: &Path, document: &Value) -> Result<(), CliError> {
    std::fs::write(path, format!("{document:#}\n")).map_err(|source| CliError::Write {
        path: path.to_owned(),
        source,
    })
}

/// The program to send, whether the file holds a version, as `pull` writes it,
/// or the program alone.
fn read_program(path: &Path) -> Result<Value, CliError> {
    let read = || -> std::io::Result<Vec<u8>> {
        if path == Path::new("-") {
            let mut text = Vec::new();
            std::io::stdin().read_to_end(&mut text)?;
            return Ok(text);
        }
        std::fs::read(path)
    };
    let text = read().map_err(|source| CliError::Read {
        path: path.to_owned(),
        source,
    })?;
    let document: Value = serde_json::from_slice(&text).map_err(|source| CliError::NotJson {
        path: path.to_owned(),
        source,
    })?;
    Ok(if document.get("program").is_some() {
        document
    } else {
        json!({ "program": document })
    })
}
