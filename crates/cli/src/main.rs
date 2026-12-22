use std::io::{IsTerminal as _, Read as _};
use std::process::ExitCode;

use clap::Parser as _;
use disblock_cli::{Cli, CliError, Environment, credentials, open_browser, run};

/// A pasted token is far shorter; this only bounds what is read by mistake.
const MAX_TOKEN_INPUT: u64 = 4_096;

#[tokio::main(flavor = "current_thread")]
async fn main() -> ExitCode {
    let cli = Cli::parse();
    if rustls::crypto::ring::default_provider()
        .install_default()
        .is_err()
    {
        eprintln!("error: a TLS provider was already installed");
        return ExitCode::FAILURE;
    }
    match start(cli).await {
        Ok(true) => ExitCode::SUCCESS,
        Ok(false) => ExitCode::FAILURE,
        // The reader of a pipe, such as `head`, has what it wanted.
        Err(CliError::Output(error)) if error.kind() == std::io::ErrorKind::BrokenPipe => {
            ExitCode::SUCCESS
        }
        Err(error) => {
            eprintln!("error: {error}");
            ExitCode::FAILURE
        }
    }
}

async fn start(cli: Cli) -> Result<bool, CliError> {
    let environment = Environment {
        config_dir: credentials::default_dir()?,
        token: std::env::var("DISBLOCK_TOKEN")
            .ok()
            .map(|token| token.trim().to_owned())
            .filter(|token| !token.is_empty()),
        open_browser: Box::new(open_browser),
        read_token: Box::new(|| {
            if std::io::stdin().is_terminal() {
                eprintln!("Paste the token, then press Enter and Ctrl+D:");
            }
            let mut token = String::new();
            std::io::stdin()
                .take(MAX_TOKEN_INPUT)
                .read_to_string(&mut token)?;
            Ok(token)
        }),
    };
    run(cli, &environment, &mut std::io::stdout().lock()).await
}
