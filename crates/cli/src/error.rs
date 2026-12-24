use std::path::PathBuf;

use thiserror::Error;

use crate::output::plain;

#[derive(Debug, Error)]
pub enum CliError {
    #[error("sign in first: run `disblock login`, or set DISBLOCK_TOKEN")]
    SignedOut,
    #[error("Disblock no longer accepts this sign-in: run `disblock login` again")]
    SignInExpired,
    /// The API refused the request; its message says why.
    #[error("{}", plain(.message))]
    Api {
        status: u16,
        code: Option<String>,
        message: String,
    },
    #[error(
        "{}: read it with `disblock pull --version` and make your changes again, \
         or save over it by giving its number to `--base`",
        plain(.0)
    )]
    Outdated(String),
    #[error("{} does not say which version it was made from: use `--base`", .0.display())]
    NoBase(PathBuf),
    #[error("nothing is online in the test environment")]
    NothingToPromote,
    #[error("cannot reach {server}: {source}")]
    Unreachable {
        server: String,
        source: reqwest::Error,
    },
    #[error("{0} did not answer as a Disblock server does")]
    UnexpectedAnswer(String),
    #[error("sign-in failed: {0}")]
    Login(String),
    #[error("no bot is named `{}`: `disblock bots` lists them", plain(.0))]
    UnknownBot(String),
    #[error("several bots are named `{}`, use an ID: {ids}", plain(.name))]
    AmbiguousBot { name: String, ids: String },
    #[error("cannot read {}: {source}", .path.display())]
    Read {
        path: PathBuf,
        source: std::io::Error,
    },
    #[error("cannot write {}: {source}", .path.display())]
    Write {
        path: PathBuf,
        source: std::io::Error,
    },
    #[error("{} is not a JSON program: {source}", .path.display())]
    NotJson {
        path: PathBuf,
        source: serde_json::Error,
    },
    #[error("cannot find your configuration folder: set DISBLOCK_CONFIG_DIR")]
    NoConfigDir,
    #[error("cannot read the token: {0}")]
    TokenInput(std::io::Error),
    #[error(transparent)]
    Output(#[from] std::io::Error),
}
