//! Calls to the public API, with the token of `DISBLOCK_TOKEN` or of the
//! account signed in, renewed when it expires.

use std::time::Duration;

use reqwest::{Method, Response, StatusCode, Url, header};
use serde::Deserialize;
use serde_json::Value;
use time::OffsetDateTime;

use crate::Environment;
use crate::credentials::{Credential, Store};
use crate::error::CliError;
use crate::login;

const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);
/// Renew a token this long before it expires, so it does not on the way.
const RENEWAL_MARGIN: time::Duration = time::Duration::seconds(60);
const MAX_RATE_LIMIT_WAITS: usize = 3;
const MAX_RATE_LIMIT_WAIT: Duration = Duration::from_secs(60);

/// Read `--url`: an HTTPS origin, or a server on this computer.
pub fn parse_server(value: &str) -> Result<String, String> {
    let url = Url::parse(value).map_err(|error| error.to_string())?;
    let local = matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    if url.scheme() != "https" && !(url.scheme() == "http" && local) {
        return Err("use an https:// address".to_owned());
    }
    if url.path() != "/" || url.query().is_some() || url.fragment().is_some() {
        return Err("use the address of the site, without a path".to_owned());
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err("use an address without a user name".to_owned());
    }
    Ok(url.origin().ascii_serialization())
}

pub fn http_client(server: &str) -> Result<reqwest::Client, CliError> {
    reqwest::Client::builder()
        .user_agent(concat!("disblock-cli/", env!("CARGO_PKG_VERSION")))
        .timeout(REQUEST_TIMEOUT)
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|source| unreachable(server, source))
}

pub fn unreachable(server: &str, source: reqwest::Error) -> CliError {
    CliError::Unreachable {
        server: server.to_owned(),
        source: source.without_url(),
    }
}

/// Read a JSON answer, `null` when there is nothing to say, or the error the
/// API describes.
pub async fn read(server: &str, response: Response) -> Result<Value, CliError> {
    #[derive(Deserialize)]
    struct Failure {
        error: String,
        code: Option<String>,
    }

    let status = response.status();
    let body = response
        .bytes()
        .await
        .map_err(|source| unreachable(server, source))?;
    if status == StatusCode::NO_CONTENT {
        return Ok(Value::Null);
    }
    if status.is_success() {
        return serde_json::from_slice(&body)
            .map_err(|_| CliError::UnexpectedAnswer(server.to_owned()));
    }
    Err(match serde_json::from_slice::<Failure>(&body) {
        Ok(failure) => CliError::Api {
            status: status.as_u16(),
            code: failure.code,
            message: failure.error,
        },
        Err(_) => CliError::Api {
            status: status.as_u16(),
            code: None,
            message: format!("{server} answered {status}"),
        },
    })
}

pub struct Api<'a> {
    server: &'a str,
    http: reqwest::Client,
    store: Store<'a>,
    credential: Credential,
}

impl<'a> Api<'a> {
    pub fn connect(server: &'a str, environment: &'a Environment) -> Result<Self, CliError> {
        let credential = match &environment.token {
            Some(token) => Credential::Personal {
                token: token.clone(),
            },
            None => Store::new(&environment.config_dir)
                .get(server)?
                .ok_or(CliError::SignedOut)?,
        };
        Self::with_credential(server, environment, credential)
    }

    pub fn with_credential(
        server: &'a str,
        environment: &'a Environment,
        credential: Credential,
    ) -> Result<Self, CliError> {
        Ok(Self {
            server,
            http: http_client(server)?,
            store: Store::new(&environment.config_dir),
            credential,
        })
    }

    pub async fn get(
        &mut self,
        path: &[&str],
        query: &[(&str, String)],
    ) -> Result<Value, CliError> {
        self.call(Method::GET, path, query, None).await
    }

    pub async fn post(&mut self, path: &[&str], body: &Value) -> Result<Value, CliError> {
        self.call(Method::POST, path, &[], Some(body)).await
    }

    pub async fn patch(&mut self, path: &[&str], body: &Value) -> Result<Value, CliError> {
        self.call(Method::PATCH, path, &[], Some(body)).await
    }

    pub async fn delete(&mut self, path: &[&str]) -> Result<(), CliError> {
        self.call(Method::DELETE, path, &[], None).await.map(drop)
    }

    async fn call(
        &mut self,
        method: Method,
        path: &[&str],
        query: &[(&str, String)],
        body: Option<&Value>,
    ) -> Result<Value, CliError> {
        let mut url = Url::parse(self.server)
            .map_err(|_| CliError::UnexpectedAnswer(self.server.to_owned()))?;
        // Each segment is escaped: an environment or a bot name stays in its place.
        if let Ok(mut segments) = url.path_segments_mut() {
            segments.clear().extend(["api", "v1"]).extend(path);
        }
        if let Credential::Oauth { expires_at, .. } = &self.credential
            && *expires_at < OffsetDateTime::now_utc() + RENEWAL_MARGIN
        {
            self.renew().await?;
        }
        let mut renewed = false;
        let mut waits = 0;
        loop {
            let mut request = self
                .http
                .request(method.clone(), url.clone())
                .query(query)
                .bearer_auth(self.token());
            if let Some(body) = body {
                request = request.json(body);
            }
            let response = request
                .send()
                .await
                .map_err(|source| unreachable(self.server, source))?;
            match response.status() {
                StatusCode::UNAUTHORIZED
                    if !renewed && matches!(self.credential, Credential::Oauth { .. }) =>
                {
                    self.renew().await?;
                    renewed = true;
                }
                StatusCode::TOO_MANY_REQUESTS if waits < MAX_RATE_LIMIT_WAITS => {
                    let wait = retry_after(&response);
                    eprintln!("Too many requests, waiting {} s…", wait.as_secs());
                    tokio::time::sleep(wait).await;
                    waits += 1;
                }
                _ => return read(self.server, response).await,
            }
        }
    }

    fn token(&self) -> &str {
        match &self.credential {
            Credential::Personal { token } => token,
            Credential::Oauth { access_token, .. } => access_token,
        }
    }

    /// Exchange the refresh token, and keep the new one before using it.
    async fn renew(&mut self) -> Result<(), CliError> {
        let Credential::Oauth { refresh_token, .. } = &self.credential else {
            return Ok(());
        };
        match login::renew(&self.http, self.server, refresh_token).await {
            Ok(credential) => {
                self.store.set(self.server, credential.clone())?;
                self.credential = credential;
                Ok(())
            }
            Err(CliError::SignInExpired) => {
                self.store.remove(self.server)?;
                Err(CliError::SignInExpired)
            }
            Err(error) => Err(error),
        }
    }
}

fn retry_after(response: &Response) -> Duration {
    response
        .headers()
        .get(header::RETRY_AFTER)
        .and_then(|value| value.to_str().ok()?.parse().ok())
        .map_or(Duration::from_secs(1), Duration::from_secs)
        .min(MAX_RATE_LIMIT_WAIT)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sends_tokens_only_to_https_or_this_computer() {
        for (value, server) in [
            ("https://disblock.org", "https://disblock.org"),
            ("https://disblock.org/", "https://disblock.org"),
            ("http://localhost:5173/", "http://localhost:5173"),
            ("http://127.0.0.1:8080", "http://127.0.0.1:8080"),
        ] {
            assert_eq!(parse_server(value).as_deref(), Ok(server));
        }
        for value in [
            "http://disblock.org",
            "http://localhost.evil.test",
            "https://disblock.org/fr",
            "https://user@disblock.org",
            "disblock.org",
            "file:///tmp",
        ] {
            assert!(parse_server(value).is_err(), "{value}");
        }
    }
}
