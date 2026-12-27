//! The `disblock` command: reads bots through the public API, saves and deploys
//! new versions of their programs, and follows what they do.
//!
//! The binary only gathers the process's surroundings in an [`Environment`], so
//! the server's tests run the real commands against the real API.

mod api;
mod commands;
pub mod credentials;
mod error;
mod login;
mod output;

use std::io::Write;
use std::path::PathBuf;

use clap::{Args, Parser, Subcommand};
use uuid::Uuid;

pub use error::CliError;
pub use login::open_browser;

/// Read, change, deploy and follow your Disblock bots.
#[derive(Debug, Parser)]
#[command(name = "disblock", version)]
pub struct Cli {
    /// The Disblock server to use.
    #[arg(
        long,
        global = true,
        env = "DISBLOCK_URL",
        default_value = "https://disblock.org",
        value_parser = api::parse_server
    )]
    url: String,
    /// Print the API's JSON instead of text.
    #[arg(long, global = true)]
    json: bool,
    #[command(subcommand)]
    command: Command,
}

#[derive(Debug, Subcommand)]
enum Command {
    /// Connect to your account through the browser, or with a personal token.
    Login(LoginArgs),
    /// Disconnect from your account and forget its tokens.
    Logout,
    /// Show the account in use and what it allows here.
    Whoami,
    /// List your bots.
    Bots,
    /// Show a bot and what runs in its environments.
    Status(BotArgs),
    /// List the saved versions of a bot.
    Versions(BotArgs),
    /// Print the program of a bot, or write it to a file.
    Pull(PullArgs),
    /// Check a program against Discord's limits and the bot's plan. Nothing is
    /// saved; the exit code is 1 when the program is refused.
    Validate(ValidateArgs),
    /// Save a program as the bot's next version, without putting it online. It
    /// is refused when the bot changed since the program was pulled.
    Push(PushArgs),
    /// Put a saved version online, in the test environment unless told
    /// otherwise.
    Deploy(DeployArgs),
    /// Put the version online in the test environment online in production.
    Promote(BotArgs),
    /// Show the latest runs of a bot.
    Logs(LogsArgs),
    /// Show how often a bot ran and failed.
    Stats(StatsArgs),
    /// Manage the addresses Disblock calls when something happens to a bot,
    /// from Pro.
    #[command(subcommand)]
    Webhooks(WebhooksCommand),
}

#[derive(Debug, Subcommand)]
enum WebhooksCommand {
    /// List the webhooks of a bot.
    List(BotArgs),
    /// Add a webhook, and show its signing secret this once.
    Create(WebhookCreateArgs),
    /// Change the address or the events of a webhook, or turn it on or off.
    Update(WebhookUpdateArgs),
    /// Delete a webhook and what it was sent.
    Delete(WebhookArgs),
    /// Sign with a new secret, shown this once; the old one stops at once.
    RenewSecret(WebhookArgs),
    /// Send a test event.
    Test(WebhookArgs),
    /// Show what a webhook was sent lately.
    Deliveries(WebhookArgs),
    /// Send a delivery again, with the same ID and content.
    Replay(ReplayArgs),
}

#[derive(Debug, Args)]
struct WebhookArgs {
    #[command(flatten)]
    bot: BotArgs,
    /// The webhook's ID, as `disblock webhooks list` shows it.
    webhook: Uuid,
}

#[derive(Debug, Args)]
struct WebhookCreateArgs {
    #[command(flatten)]
    bot: BotArgs,
    /// The address to call, starting with https://.
    address: String,
    /// The events to send, separated by commas: deployment.succeeded,
    /// deployment.failed, runs.failed, token.rejected, quota.reached and
    /// bot.suspended.
    #[arg(long, required = true, value_delimiter = ',')]
    events: Vec<String>,
}

#[derive(Debug, Args)]
#[command(group = clap::ArgGroup::new("changes").required(true).multiple(true))]
struct WebhookUpdateArgs {
    #[command(flatten)]
    webhook: WebhookArgs,
    /// The address to call from now on, starting with https://.
    #[arg(long, group = "changes")]
    address: Option<String>,
    /// The events to send from now on, separated by commas.
    #[arg(long, group = "changes", value_delimiter = ',')]
    events: Vec<String>,
    /// Turn it on again.
    #[arg(long, group = "changes")]
    on: bool,
    /// Send nothing until it is turned on again.
    #[arg(long, group = "changes", conflicts_with = "on")]
    off: bool,
}

#[derive(Debug, Args)]
struct ReplayArgs {
    #[command(flatten)]
    webhook: WebhookArgs,
    /// The delivery's ID, as `disblock webhooks deliveries` shows it.
    delivery: Uuid,
}

#[derive(Debug, Args)]
struct LoginArgs {
    /// Read a personal token from the standard input instead of opening the
    /// browser. In CI, set DISBLOCK_TOKEN instead of signing in.
    #[arg(long)]
    with_token: bool,
    /// Print the address to open instead of opening the browser.
    #[arg(long, conflicts_with = "with_token")]
    no_browser: bool,
}

#[derive(Debug, Args)]
struct BotArgs {
    /// The bot's ID, or its name.
    bot: String,
}

#[derive(Debug, Args)]
struct PullArgs {
    #[command(flatten)]
    bot: BotArgs,
    /// The environment whose online program is read.
    #[arg(long, default_value = "production")]
    env: String,
    /// A saved version instead of the one online.
    #[arg(long, conflicts_with = "env")]
    version: Option<i32>,
    /// The file to write; the standard output when omitted.
    #[arg(short, long)]
    output: Option<PathBuf>,
}

#[derive(Debug, Args)]
struct ValidateArgs {
    #[command(flatten)]
    bot: BotArgs,
    /// The program, as `disblock pull` writes it; `-` for the standard input.
    file: PathBuf,
}

#[derive(Debug, Args)]
struct PushArgs {
    #[command(flatten)]
    bot: BotArgs,
    /// The program, as `disblock pull` writes it; `-` for the standard input.
    /// The version saved is then written in the file, ready for the next push.
    file: PathBuf,
    /// The version the program was made from, instead of the one in the file; 0
    /// for a bot without versions.
    #[arg(long)]
    base: Option<i32>,
}

#[derive(Debug, Args)]
struct DeployArgs {
    #[command(flatten)]
    bot: BotArgs,
    /// The number of the version, as `disblock versions` lists them.
    version: i32,
    #[arg(long, default_value = "test")]
    env: String,
}

#[derive(Debug, Args)]
struct LogsArgs {
    #[command(flatten)]
    bot: BotArgs,
    #[arg(long, default_value = "production")]
    env: String,
    /// Only the runs that failed.
    #[arg(long)]
    failed: bool,
    /// How many runs to show.
    #[arg(short = 'n', long, default_value_t = 50, value_parser = clap::value_parser!(u16).range(1..=1000))]
    limit: u16,
    /// Keep showing new runs until interrupted.
    #[arg(short, long)]
    follow: bool,
}

#[derive(Debug, Args)]
struct StatsArgs {
    #[command(flatten)]
    bot: BotArgs,
    #[arg(long, default_value = "production")]
    env: String,
    #[arg(long, default_value_t = 14, value_parser = clap::value_parser!(u8).range(1..=30))]
    days: u8,
}

type OpenBrowser = Box<dyn Fn(&str) -> std::io::Result<()>>;
type ReadToken = Box<dyn Fn() -> std::io::Result<String>>;

/// What the command takes from the process it runs in.
pub struct Environment {
    /// Where the account's tokens are kept.
    pub config_dir: PathBuf,
    /// `DISBLOCK_TOKEN`, used instead of the account signed in.
    pub token: Option<String>,
    pub open_browser: OpenBrowser,
    pub read_token: ReadToken,
}

/// Run a command. `false` means it did its work and the answer is negative: the
/// program checked is not valid.
pub async fn run(
    cli: Cli,
    environment: &Environment,
    out: &mut dyn Write,
) -> Result<bool, CliError> {
    commands::run(cli, environment, out).await
}
