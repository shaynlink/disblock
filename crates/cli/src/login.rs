//! The browser sign-in: OAuth 2.1 with PKCE, answered on a port of this
//! computer (RFC 8252).

use std::process::Stdio;
use std::time::Duration;

use base64::Engine as _;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use reqwest::{StatusCode, Url};
use serde::Deserialize;
use sha2::{Digest as _, Sha256};
use time::OffsetDateTime;
use tokio::io::{AsyncReadExt as _, AsyncWriteExt as _};
use tokio::net::{TcpListener, TcpStream};

use crate::api::unreachable;
use crate::credentials::Credential;
use crate::error::CliError;

/// The client the server knows as this tool (`oauth::clients`).
const CLIENT_ID: &str = "disblock-cli";
/// What this version of the tool uses. The account may still refuse a part, and
/// the consent page leaves production out unless its box is ticked.
const SCOPES: &str =
    "bots:read logs:read programs:write webhooks:manage deploy:test deploy:production";
const SIGN_IN_TIMEOUT: Duration = Duration::from_secs(600);
const CALLBACK_TIMEOUT: Duration = Duration::from_secs(5);
const MAX_CALLBACK_BYTES: usize = 8 * 1024;

#[derive(Deserialize)]
struct ServerMetadata {
    issuer: String,
    authorization_endpoint: String,
    token_endpoint: String,
    revocation_endpoint: String,
}

#[derive(Deserialize)]
struct Tokens {
    access_token: String,
    refresh_token: String,
    expires_in: i64,
}

impl From<Tokens> for Credential {
    fn from(tokens: Tokens) -> Self {
        Self::Oauth {
            access_token: tokens.access_token,
            refresh_token: tokens.refresh_token,
            expires_at: OffsetDateTime::now_utc() + time::Duration::seconds(tokens.expires_in),
        }
    }
}

/// Sign in through the browser. `show` receives the address to open.
pub async fn sign_in(
    http: &reqwest::Client,
    server: &str,
    show: impl FnOnce(&str),
) -> Result<Credential, CliError> {
    let metadata = discover(http, server).await?;
    let listener = TcpListener::bind(("127.0.0.1", 0)).await?;
    let redirect = format!(
        "http://127.0.0.1:{}/callback",
        listener.local_addr()?.port()
    );
    let (state, verifier) = (random(), random());
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    let authorization = Url::parse_with_params(
        &metadata.authorization_endpoint,
        [
            ("client_id", CLIENT_ID),
            ("redirect_uri", &redirect),
            ("response_type", "code"),
            ("scope", SCOPES),
            ("state", &state),
            ("code_challenge", &challenge),
            ("code_challenge_method", "S256"),
            ("resource", &format!("{server}/api/v1")),
        ],
    )
    .map_err(|_| CliError::UnexpectedAnswer(server.to_owned()))?;
    show(authorization.as_str());

    let answer = tokio::time::timeout(
        SIGN_IN_TIMEOUT,
        wait_for_answer(&listener, &state, &metadata.issuer),
    )
    .await
    .map_err(|_| CliError::Login("nobody answered in the browser".to_owned()))?;
    let code = answer?;
    let response = http
        .post(&metadata.token_endpoint)
        .form(&[
            ("grant_type", "authorization_code"),
            ("client_id", CLIENT_ID),
            ("code", &code),
            ("redirect_uri", &redirect),
            ("code_verifier", &verifier),
        ])
        .send()
        .await
        .map_err(|source| unreachable(server, source))?;
    if !response.status().is_success() {
        return Err(CliError::Login(format!(
            "the server refused the code ({})",
            response.status()
        )));
    }
    read_tokens(server, response).await
}

/// Exchange a refresh token for new tokens.
pub async fn renew(
    http: &reqwest::Client,
    server: &str,
    refresh_token: &str,
) -> Result<Credential, CliError> {
    let metadata = discover(http, server).await?;
    let response = http
        .post(&metadata.token_endpoint)
        .form(&[
            ("grant_type", "refresh_token"),
            ("client_id", CLIENT_ID),
            ("refresh_token", refresh_token),
        ])
        .send()
        .await
        .map_err(|source| unreachable(server, source))?;
    // The only refusal of a well-formed renewal: the token is not valid anymore.
    if response.status() == StatusCode::BAD_REQUEST {
        return Err(CliError::SignInExpired);
    }
    read_tokens(server, response).await
}

/// End the sign-in on the server: its tokens stop working.
pub async fn revoke(
    http: &reqwest::Client,
    server: &str,
    refresh_token: &str,
) -> Result<(), CliError> {
    let metadata = discover(http, server).await?;
    let response = http
        .post(&metadata.revocation_endpoint)
        .form(&[("token", refresh_token)])
        .send()
        .await
        .map_err(|source| unreachable(server, source))?;
    if response.status().is_success() {
        Ok(())
    } else {
        Err(CliError::UnexpectedAnswer(server.to_owned()))
    }
}

async fn read_tokens(server: &str, response: reqwest::Response) -> Result<Credential, CliError> {
    if !response.status().is_success() {
        return Err(CliError::UnexpectedAnswer(server.to_owned()));
    }
    let tokens: Tokens = response
        .json()
        .await
        .map_err(|_| CliError::UnexpectedAnswer(server.to_owned()))?;
    Ok(tokens.into())
}

async fn discover(http: &reqwest::Client, server: &str) -> Result<ServerMetadata, CliError> {
    let response = http
        .get(format!("{server}/.well-known/oauth-authorization-server"))
        .send()
        .await
        .map_err(|source| unreachable(server, source))?;
    let metadata: ServerMetadata = response
        .json()
        .await
        .map_err(|_| CliError::UnexpectedAnswer(server.to_owned()))?;
    // The tokens go where this document says: it must speak for this server.
    if metadata.issuer != server {
        return Err(CliError::UnexpectedAnswer(server.to_owned()));
    }
    Ok(metadata)
}

fn random() -> String {
    let mut bytes = [0_u8; 32];
    rand::fill(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

/// The code the browser brings back. Browsers also ask for an icon or open
/// connections they do not use, which are not the answer.
async fn wait_for_answer(
    listener: &TcpListener,
    state: &str,
    issuer: &str,
) -> Result<String, CliError> {
    loop {
        let (mut stream, _) = listener.accept().await?;
        let Ok(Some(target)) =
            tokio::time::timeout(CALLBACK_TIMEOUT, read_target(&mut stream)).await
        else {
            continue;
        };
        let Some(answer) = parse_answer(&target, state, issuer) else {
            respond(&mut stream, "404 Not Found", "This page does not exist.").await;
            continue;
        };
        let message = match &answer {
            Ok(_) => "You are signed in. You can close this page and return to the terminal.",
            Err(_) => "Access was not given. You can close this page and return to the terminal.",
        };
        respond(&mut stream, "200 OK", message).await;
        return answer.map_err(CliError::Login);
    }
}

/// The path and query of an HTTP request, if it is one.
async fn read_target(stream: &mut TcpStream) -> Option<String> {
    let mut request = Vec::new();
    let mut chunk = [0_u8; 1024];
    while !request.windows(4).any(|window| window == b"\r\n\r\n") {
        let read = stream.read(&mut chunk).await.ok()?;
        if read == 0 || request.len() + read > MAX_CALLBACK_BYTES {
            return None;
        }
        request.extend_from_slice(&chunk[..read]);
    }
    let request = String::from_utf8(request).ok()?;
    let mut line = request.lines().next()?.split(' ');
    (line.next()? == "GET").then_some(())?;
    line.next().map(str::to_owned)
}

/// What a request to the callback answers: a code, or why there is none. `None`
/// when it does not come from this sign-in.
fn parse_answer(target: &str, state: &str, issuer: &str) -> Option<Result<String, String>> {
    let url = Url::parse("http://127.0.0.1").ok()?.join(target).ok()?;
    let parameter = |name: &str| {
        url.query_pairs()
            .find(|(key, _)| key == name)
            .map(|(_, value)| value.into_owned())
    };
    if url.path() != "/callback"
        || parameter("state").as_deref() != Some(state)
        || parameter("iss").as_deref() != Some(issuer)
    {
        return None;
    }
    if let Some(code) = parameter("code") {
        return Some(Ok(code));
    }
    Some(Err(match parameter("error").as_deref() {
        Some("access_denied") => "access was denied in the browser".to_owned(),
        Some(error) => format!("the server answered {error}"),
        None => "the server gave no code".to_owned(),
    }))
}

async fn respond(stream: &mut TcpStream, status: &str, message: &str) {
    let body =
        format!("<!doctype html><meta charset=\"utf-8\"><title>Disblock</title><p>{message}</p>");
    let response = format!(
        "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    // The sign-in goes on in the terminal even if the browser went away.
    if stream.write_all(response.as_bytes()).await.is_ok() {
        let _ = stream.shutdown().await;
    }
}

/// Open `url` in the user's browser.
pub fn open_browser(url: &str) -> std::io::Result<()> {
    let mut command = if cfg!(target_os = "macos") {
        std::process::Command::new("open")
    } else if cfg!(windows) {
        let mut command = std::process::Command::new("rundll32");
        command.arg("url.dll,FileProtocolHandler");
        command
    } else {
        std::process::Command::new("xdg-open")
    };
    command
        .arg(url)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map(drop)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_only_the_answer_to_this_sign_in() {
        let answer = |target: &str| parse_answer(target, "s", "https://disblock.test");
        let iss = "iss=https%3A%2F%2Fdisblock.test";
        assert_eq!(
            answer(&format!("/callback?code=c%26d&state=s&{iss}")),
            Some(Ok("c&d".to_owned()))
        );
        assert_eq!(
            answer(&format!("/callback?error=access_denied&state=s&{iss}")),
            Some(Err("access was denied in the browser".to_owned()))
        );
        for target in [
            "/favicon.ico".to_owned(),
            format!("/callback?code=c&state=other&{iss}"),
            format!("/callback?code=c&{iss}"),
            "/callback?code=c&state=s".to_owned(),
            "/callback?code=c&state=s&iss=https%3A%2F%2Fevil.test".to_owned(),
            format!("/other?code=c&state=s&{iss}"),
        ] {
            assert_eq!(answer(&target), None, "{target}");
        }
    }
}
