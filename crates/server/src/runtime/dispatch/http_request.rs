//! The "HTTP request" block: placeholders of the response, retries, pagination
//! and the request itself.

use std::time::Duration;

use disblock_program::{Bilingual, French, HttpMethod, HttpPagination, HttpRetryPolicy};

use crate::runtime::outbound;

use super::{
    HttpResponseState, MAX_HTTP_REQUEST_URL_LEN, MAX_HTTP_RESPONSE_HEADER_LEN,
    MAX_HTTP_RESPONSE_HEADERS, RunCreatedState,
};

pub(super) fn replace_created_placeholders(text: &str, created: &RunCreatedState) -> String {
    let mut out = text.to_owned();
    if let Some(channel_id) = created.channel {
        let id_str = channel_id.get().to_string();
        out = out
            .replace("{created.channel}", &format!("<#{id_str}>"))
            .replace("{created.channel.id}", &id_str);
    }
    if let Some(role_id) = created.role {
        let id_str = role_id.get().to_string();
        out = out
            .replace("{created.role}", &format!("<@&{id_str}>"))
            .replace("{created.role.id}", &id_str);
    }
    if let Some(emoji_id) = created.emoji {
        out = out.replace("{created.emoji.id}", &emoji_id.get().to_string());
    }
    if let Some(sticker_id) = created.sticker {
        out = out.replace("{created.sticker.id}", &sticker_id.get().to_string());
    }
    if let Some(code) = created.invite_code.as_deref() {
        out = out.replace("{created.invite.code}", code).replace(
            "{created.invite.url}",
            &format!("https://discord.gg/{code}"),
        );
    }
    if let Some(event_id) = created.scheduled_event {
        out = out.replace("{created.event.id}", &event_id.get().to_string());
    }
    if let Some((webhook_id, _)) = created.webhook {
        out = out.replace("{created.webhook.id}", &webhook_id.get().to_string());
    }
    if let Some(task_id) = created.task {
        out = out.replace("{created.task.id}", &task_id.to_string());
    }
    if let Some(http) = created.http_response.as_ref() {
        out = expand_http_placeholders(&out, http);
    }
    if let Some(read) = created.discord_read.as_ref() {
        out = expand_discord_read_placeholders(&out, read);
    }
    out
}

pub(super) const MAX_HTTP_PLACEHOLDER_LEN: usize = 1_900;
pub(super) const MAX_HTTP_RESPONSE_BYTES: usize = 16_384;
pub(super) const HTTP_REQUEST_TIMEOUT: Duration = Duration::from_secs(5);

pub(super) fn truncate_str_chars(text: &str, max_chars: usize) -> String {
    let mut chars = text.chars();
    let prefix: String = chars.by_ref().take(max_chars).collect();
    prefix
}

pub(super) fn lookup_json_path(value: &serde_json::Value, path: &str) -> Option<String> {
    if path.is_empty() {
        return None;
    }
    let mut current = value;
    for segment in path.split('.') {
        if segment.is_empty() {
            return None;
        }
        current = match current {
            serde_json::Value::Object(map) => map.get(segment)?,
            serde_json::Value::Array(items) => {
                let idx = segment.parse::<usize>().ok()?;
                items.get(idx)?
            }
            _ => return None,
        };
    }
    Some(match current {
        serde_json::Value::String(s) => s.clone(),
        serde_json::Value::Number(n) => n.to_string(),
        serde_json::Value::Bool(b) => b.to_string(),
        serde_json::Value::Null => String::new(),
        other => other.to_string(),
    })
}

pub(super) fn expand_discord_read_placeholders(text: &str, value: &serde_json::Value) -> String {
    let mut out = text.replace(
        "{discord.read.json}",
        &truncate_str_chars(&value.to_string(), MAX_HTTP_PLACEHOLDER_LEN),
    );
    const PREFIX: &str = "{discord.read.json.";
    let mut result = String::with_capacity(out.len());
    let mut cursor = 0;
    while let Some(rel_start) = out[cursor..].find(PREFIX) {
        let start = cursor + rel_start;
        result.push_str(&out[cursor..start]);
        let path_start = start + PREFIX.len();
        let Some(rel_end) = out[path_start..].find('}') else {
            result.push_str(&out[start..]);
            cursor = out.len();
            break;
        };
        let end = path_start + rel_end;
        let path = &out[path_start..end];
        let replacement = lookup_json_path(value, path)
            .map(|raw| truncate_str_chars(&raw, MAX_HTTP_PLACEHOLDER_LEN))
            .unwrap_or_default();
        result.push_str(&replacement);
        cursor = end + 1;
    }
    if cursor < out.len() {
        result.push_str(&out[cursor..]);
    }
    out = result;
    if let Some(count) = value.get("count") {
        out = out.replace("{discord.read.count}", &count.to_string());
    }
    if let Some(found) = value.get("found") {
        out = out.replace(
            "{discord.read.found}",
            if found.as_bool().unwrap_or(false) {
                "true"
            } else {
                "false"
            },
        );
    }
    out
}

pub(super) fn expand_http_placeholders(text: &str, http: &HttpResponseState) -> String {
    let mut out = text
        .replace("{http.status}", &http.status.to_string())
        .replace("{http.ok}", if http.ok { "true" } else { "false" })
        .replace(
            "{http.body}",
            &truncate_str_chars(&http.body, MAX_HTTP_PLACEHOLDER_LEN),
        );

    let prefix = "{http.json.";
    let mut result = String::with_capacity(out.len());
    let mut cursor = 0;
    while let Some(rel_start) = out[cursor..].find(prefix) {
        let start = cursor + rel_start;
        result.push_str(&out[cursor..start]);
        let path_start = start + prefix.len();
        let Some(rel_end) = out[path_start..].find('}') else {
            result.push_str(&out[start..]);
            cursor = out.len();
            break;
        };
        let end = path_start + rel_end;
        let path = &out[path_start..end];
        if path.contains('{') || path.chars().any(char::is_whitespace) {
            result.push_str(&out[start..=end]);
        } else {
            let value = http
                .json
                .as_ref()
                .and_then(|json| lookup_json_path(json, path))
                .map(|raw| truncate_str_chars(&raw, MAX_HTTP_PLACEHOLDER_LEN))
                .unwrap_or_default();
            result.push_str(&value);
        }
        cursor = end + 1;
    }
    if cursor < out.len() {
        result.push_str(&out[cursor..]);
    }
    out = result;
    expand_http_header_placeholders(&out, http)
}

pub(super) fn expand_http_header_placeholders(text: &str, http: &HttpResponseState) -> String {
    const PREFIX: &str = "{http.header.";
    let mut result = String::with_capacity(text.len());
    let mut cursor = 0;
    while let Some(rel_start) = text[cursor..].find(PREFIX) {
        let start = cursor + rel_start;
        result.push_str(&text[cursor..start]);
        let name_start = start + PREFIX.len();
        let Some(rel_end) = text[name_start..].find('}') else {
            result.push_str(&text[start..]);
            cursor = text.len();
            break;
        };
        let end = name_start + rel_end;
        let name = &text[name_start..end];
        if !is_valid_http_header_name(name) {
            result.push_str(&text[start..=end]);
        } else {
            let value = http
                .headers
                .iter()
                .find_map(|(stored_name, value)| {
                    stored_name.eq_ignore_ascii_case(name).then_some(value)
                })
                .map(|value| truncate_str_chars(value, MAX_HTTP_PLACEHOLDER_LEN))
                .unwrap_or_default();
            result.push_str(&value);
        }
        cursor = end + 1;
    }
    if cursor < text.len() {
        result.push_str(&text[cursor..]);
    }
    result
}

pub(super) fn is_valid_http_header_name(name: &str) -> bool {
    !name.is_empty()
        && name
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
}

pub(super) fn is_sensitive_http_header(name: &str) -> bool {
    matches!(
        name.to_ascii_lowercase().as_str(),
        "authorization" | "proxy-authorization" | "cookie" | "set-cookie"
    )
}

/// What an HTTP request block sends, before its retry, timeout and
/// pagination policy.
#[derive(Clone, Copy)]
pub(super) struct OutgoingHttpRequest<'a> {
    pub(super) method: HttpMethod,
    pub(super) url: &'a str,
    pub(super) query: &'a [(String, String)],
    pub(super) headers: &'a [(String, String)],
    pub(super) body: Option<&'a str>,
}

pub(super) async fn perform_http_request_with_policy(
    client: &reqwest::Client,
    request: OutgoingHttpRequest<'_>,
    retry: Option<HttpRetryPolicy>,
    timeout_seconds: Option<u8>,
    pagination: Option<&HttpPagination>,
) -> Result<HttpResponseState, Bilingual> {
    let page_count = pagination.map_or(1, |settings| settings.max_pages);
    let mut pages = Vec::with_capacity(usize::from(page_count));
    for offset in 0..page_count {
        let mut page_query = request.query.to_vec();
        if let Some(settings) = pagination {
            page_query.retain(|(name, _)| name != &settings.page_parameter);
            page_query.push((
                settings.page_parameter.clone(),
                settings
                    .start_page
                    .saturating_add(i64::from(offset))
                    .to_string(),
            ));
        }
        let page = OutgoingHttpRequest {
            query: &page_query,
            ..request
        };
        let response =
            perform_http_request_with_retry(client, page, retry, timeout_seconds).await?;
        let empty_page = matches!(response.json, Some(serde_json::Value::Array(ref values)) if values.is_empty());
        pages.push(response);
        if pagination.is_some_and(|settings| settings.stop_on_empty && empty_page) {
            break;
        }
    }

    let mut last = pages
        .pop()
        .expect("HTTP pagination always fetches one page");
    if pagination.is_some() {
        let json = pages
            .iter()
            .chain(std::iter::once(&last))
            .map(|response| response.json.clone())
            .collect::<Option<Vec<_>>>()
            .map(serde_json::Value::Array);
        if let Some(json) = json {
            last.body = truncate_str_chars(&json.to_string(), MAX_HTTP_RESPONSE_BYTES);
            last.json = Some(json);
        }
    }
    Ok(last)
}

pub(super) async fn perform_http_request_with_retry(
    client: &reqwest::Client,
    request: OutgoingHttpRequest<'_>,
    retry: Option<HttpRetryPolicy>,
    timeout_seconds: Option<u8>,
) -> Result<HttpResponseState, Bilingual> {
    let attempts = retry.map_or(1, |policy| policy.attempts);
    let backoff = retry.map_or(0, |policy| u64::from(policy.backoff_seconds));
    for attempt in 0..attempts {
        match perform_http_request_once(client, request, timeout_seconds).await {
            Ok(response)
                if attempt + 1 >= attempts
                    || !(response.status == 429 || response.status >= 500) =>
            {
                return Ok(response);
            }
            Ok(_) | Err(_) if attempt + 1 < attempts => {
                let multiplier = 1_u64 << u32::from(attempt).min(5);
                tokio::time::sleep(Duration::from_secs(
                    backoff.saturating_mul(multiplier).min(60),
                ))
                .await;
            }
            Err(error) => return Err(error),
            Ok(response) => return Ok(response),
        }
    }
    unreachable!("validated HTTP retry has at least one attempt")
}

pub(super) async fn perform_http_request_once(
    client: &reqwest::Client,
    request: OutgoingHttpRequest<'_>,
    timeout_seconds: Option<u8>,
) -> Result<HttpResponseState, Bilingual> {
    let OutgoingHttpRequest {
        method,
        url: raw_url,
        query,
        headers,
        body,
    } = request;
    let mut parsed = reqwest::Url::parse(raw_url).map_err(|_| {
        Bilingual::new(
            "HTTP request URL could not be parsed",
            "l'URL de la requête HTTP est illisible",
        )
    })?;
    if parsed.scheme() != "https" || !parsed.username().is_empty() || parsed.password().is_some() {
        return Err(Bilingual::new(
            "HTTP request URL must use https:// without credentials",
            "l'URL de la requête HTTP doit utiliser https://, sans identifiants",
        ));
    }
    let host = parsed.host_str().ok_or_else(|| {
        Bilingual::new(
            "HTTP request URL is missing a hostname",
            "l'URL de la requête HTTP n'a pas de nom d'hôte",
        )
    })?;
    outbound::check_host(host).map_err(|refused| refused.bilingual())?;

    if !query.is_empty() {
        let mut pairs = parsed.query_pairs_mut();
        for (name, value) in query {
            pairs.append_pair(name, value);
        }
    }
    if parsed.as_str().len() > MAX_HTTP_REQUEST_URL_LEN {
        return Err(Bilingual::new(
            format!(
                "HTTP request URL with query parameters exceeds {MAX_HTTP_REQUEST_URL_LEN} characters"
            ),
            format!(
                "l'URL de la requête HTTP dépasse {MAX_HTTP_REQUEST_URL_LEN} caractères avec ses paramètres"
            ),
        ));
    }

    let reqwest_method = match method {
        HttpMethod::Get => reqwest::Method::GET,
        HttpMethod::Post => reqwest::Method::POST,
        HttpMethod::Put => reqwest::Method::PUT,
        HttpMethod::Patch => reqwest::Method::PATCH,
        HttpMethod::Delete => reqwest::Method::DELETE,
    };
    let mut request = client.request(reqwest_method, parsed).timeout(
        timeout_seconds.map_or(HTTP_REQUEST_TIMEOUT, |seconds| {
            Duration::from_secs(u64::from(seconds))
        }),
    );
    for (name, value) in headers {
        request = request.header(name.as_str(), value.as_str());
    }
    if let Some(body_text) = body {
        request = request.body(body_text.to_owned());
    }

    let mut response = request.send().await.map_err(|error| {
        outbound::refusal(&error).map_or_else(
            || {
                Bilingual::new(
                    format!("HTTP request failed: {error}"),
                    format!("la requête HTTP a échoué : {error}"),
                )
            },
            French::bilingual,
        )
    })?;
    let status = response.status().as_u16();
    let ok = response.status().is_success();
    let headers = response
        .headers()
        .iter()
        .filter(|(name, _)| !is_sensitive_http_header(name.as_str()))
        .filter_map(|(name, value)| {
            value.to_str().ok().map(|value| {
                (
                    name.as_str().to_owned(),
                    truncate_str_chars(value, MAX_HTTP_RESPONSE_HEADER_LEN),
                )
            })
        })
        .take(MAX_HTTP_RESPONSE_HEADERS)
        .collect();
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|e| {
        Bilingual::new(
            format!("failed while reading HTTP response: {e}"),
            format!("la lecture de la réponse HTTP a échoué : {e}"),
        )
    })? {
        let remaining = MAX_HTTP_RESPONSE_BYTES.saturating_sub(bytes.len());
        if remaining == 0 {
            break;
        }
        let take = chunk.len().min(remaining);
        bytes.extend_from_slice(&chunk[..take]);
        if bytes.len() >= MAX_HTTP_RESPONSE_BYTES {
            break;
        }
    }
    let body_str = String::from_utf8_lossy(&bytes).into_owned();
    let json = serde_json::from_str::<serde_json::Value>(&body_str).ok();
    Ok(HttpResponseState {
        status,
        ok,
        body: body_str,
        json,
        headers,
    })
}
