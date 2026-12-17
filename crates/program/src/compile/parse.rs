//! Parsers for the literal values blocks take: IDs, file names, colors, URLs,
//! images, HTTP headers and queries, and emojis.

use base64::Engine;

use crate::french::Bilingual;
use crate::media::media_id;
use crate::model::WebhookSignatureAlgorithm;
use crate::run::EmojiRef;

use super::{
    MAX_ATTACHMENT_FILENAME_LEN, MAX_AUTOMOD_KEYWORD_LEN, MAX_AUTOMOD_KEYWORDS,
    MAX_GUILD_ICON_DATA_URI_LEN, MAX_HTTP_HEADERS, MAX_HTTP_QUERY_PARAMETERS,
    MAX_HTTP_QUERY_VALUE_LEN, MAX_STICKER_FILE_BYTES, StepError,
};

pub(super) fn check_archive_duration(minutes: Option<u16>) -> Result<Option<u16>, StepError> {
    match minutes {
        None | Some(60 | 1440 | 4320 | 10080) => Ok(minutes),
        Some(_) => Err(StepError::InvalidArchiveDuration),
    }
}

pub(super) fn check_filename(value: &str) -> Result<String, StepError> {
    let trimmed = value.trim();
    if trimmed.is_empty()
        || trimmed.chars().count() > MAX_ATTACHMENT_FILENAME_LEN
        || trimmed.contains(['/', '\\'])
        || trimmed.contains("..")
    {
        return Err(StepError::InvalidFilename(value.to_owned()));
    }
    Ok(trimmed.to_owned())
}

pub(super) fn parse_id(value: &str) -> Result<u64, StepError> {
    let trimmed = value.trim();
    let valid_shape =
        (17..=20).contains(&trimmed.len()) && trimmed.bytes().all(|b| b.is_ascii_digit());
    match trimmed.parse::<u64>() {
        Ok(id) if valid_shape && id != 0 => Ok(id),
        _ => Err(StepError::InvalidId(value.to_owned())),
    }
}

pub(super) fn parse_automod_keywords(raw: &str) -> Option<Vec<String>> {
    let keywords: Vec<String> = raw
        .split(',')
        .map(str::trim)
        .filter(|item| !item.is_empty())
        .map(str::to_owned)
        .collect();
    if keywords.is_empty()
        || keywords.len() > MAX_AUTOMOD_KEYWORDS
        || keywords
            .iter()
            .any(|item| item.chars().count() > MAX_AUTOMOD_KEYWORD_LEN)
    {
        return None;
    }
    Some(keywords)
}

pub(super) fn parse_color(value: &str) -> Result<Option<u32>, StepError> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    let hex = trimmed.strip_prefix('#').unwrap_or(trimmed);
    if hex.len() != 6 || !hex.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(StepError::InvalidColor(value.to_owned()));
    }
    u32::from_str_radix(hex, 16)
        .map(Some)
        .map_err(|_| StepError::InvalidColor(value.to_owned()))
}

pub(super) fn optional_url(
    value: Option<&str>,
    max_len: usize,
) -> Result<Option<String>, StepError> {
    let Some(value) = value else {
        return Ok(None);
    };
    if value.trim().is_empty() {
        return Ok(None);
    }
    parse_url(value, max_len).map(Some)
}

pub(super) fn optional_guild_icon(value: &str) -> Result<Option<String>, StepError> {
    let value = value.trim();
    if value.is_empty() {
        return Ok(None);
    }
    if value.chars().count() > MAX_GUILD_ICON_DATA_URI_LEN {
        return Err(StepError::InvalidGuildIcon);
    }
    let Some((media_type, data)) = value.split_once(";base64,") else {
        return Err(StepError::InvalidGuildIcon);
    };
    if ![
        "data:image/png",
        "data:image/jpeg",
        "data:image/jpg",
        "data:image/webp",
        "data:image/gif",
    ]
    .iter()
    .any(|prefix| media_type.eq_ignore_ascii_case(prefix))
    {
        return Err(StepError::InvalidGuildIcon);
    }
    if data.is_empty()
        || base64::engine::general_purpose::STANDARD
            .decode(data)
            .is_err()
    {
        return Err(StepError::InvalidGuildIcon);
    }
    Ok(Some(value.to_owned()))
}

pub(super) fn required_emoji_image(value: &str) -> Result<String, StepError> {
    let value = value.trim();
    if value.is_empty() || value.chars().count() > MAX_GUILD_ICON_DATA_URI_LEN {
        return Err(StepError::InvalidEmojiImage);
    }
    let Some((media_type, data)) = value.split_once(";base64,") else {
        return Err(StepError::InvalidEmojiImage);
    };
    if ![
        "data:image/png",
        "data:image/jpeg",
        "data:image/jpg",
        "data:image/webp",
        "data:image/gif",
    ]
    .iter()
    .any(|prefix| media_type.eq_ignore_ascii_case(prefix))
    {
        return Err(StepError::InvalidEmojiImage);
    }
    if data.is_empty()
        || base64::engine::general_purpose::STANDARD
            .decode(data)
            .is_err()
    {
        return Err(StepError::InvalidEmojiImage);
    }
    Ok(value.to_owned())
}

pub(super) fn decode_sticker_file(value: &str) -> Result<Vec<u8>, StepError> {
    let file = base64::engine::general_purpose::STANDARD
        .decode(value.trim())
        .map_err(|_| StepError::InvalidStickerFile)?;
    if file.is_empty() {
        return Err(StepError::InvalidStickerFile);
    }
    if file.len() > MAX_STICKER_FILE_BYTES {
        return Err(StepError::StickerFileTooLarge);
    }
    Ok(file)
}

pub(super) fn parse_url(value: &str, max_len: usize) -> Result<String, StepError> {
    let trimmed = value.trim();
    let rest = trimmed
        .strip_prefix("https://")
        .or_else(|| trimmed.strip_prefix("http://"))
        .ok_or_else(|| StepError::InvalidUrl(value.to_owned()))?;
    if rest.is_empty()
        || trimmed.chars().count() > max_len
        || trimmed.chars().any(char::is_whitespace)
    {
        return Err(StepError::InvalidUrl(value.to_owned()));
    }
    Ok(trimmed.to_owned())
}

/// The address of an image, or one of the Cloud.
pub(super) fn parse_image(value: &str, max_len: usize) -> Result<String, StepError> {
    if media_id(value).is_some() {
        return Ok(value.trim().to_owned());
    }
    parse_url(value, max_len)
}

pub(super) fn optional_image(
    value: Option<&str>,
    max_len: usize,
) -> Result<Option<String>, StepError> {
    value
        .filter(|value| !value.trim().is_empty())
        .map(|value| parse_image(value, max_len))
        .transpose()
}

pub(super) const MAX_HTTP_URL_LEN: usize = 2_048;

pub(super) fn validate_http_url_template(value: &str) -> Result<String, StepError> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Err(StepError::InvalidHttpUrl("cannot be empty"));
    }
    if trimmed.chars().count() > MAX_HTTP_URL_LEN {
        return Err(StepError::InvalidHttpUrl("must be at most 2048 characters"));
    }
    if trimmed.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err(StepError::InvalidHttpUrl(
            "cannot contain whitespace or control characters",
        ));
    }
    if trimmed.starts_with("http://") {
        return Err(StepError::InvalidHttpUrl(
            "must use https:// (http:// is not allowed)",
        ));
    }
    if let Some(rest) = trimmed.strip_prefix("https://") {
        let authority = rest.split(['/', '?', '#']).next().unwrap_or("");
        if authority.is_empty() {
            return Err(StepError::InvalidHttpUrl("must include a hostname"));
        }
        if authority.contains('@') {
            return Err(StepError::InvalidHttpUrl(
                "cannot include username or password credentials",
            ));
        }
        let host = if let Some(after_open) = authority.strip_prefix('[') {
            after_open.split(']').next().unwrap_or("")
        } else {
            authority.split(':').next().unwrap_or("")
        };
        let host_lower = host.trim_end_matches('.').to_ascii_lowercase();
        if host_lower.is_empty()
            || host_lower == "localhost"
            || host_lower.ends_with(".localhost")
            || host_lower.ends_with(".local")
            || host_lower.ends_with(".internal")
            || host_lower == "127.0.0.1"
            || host_lower == "0.0.0.0"
            || host_lower == "::1"
        {
            return Err(StepError::InvalidHttpUrl(
                "cannot target localhost or internal addresses",
            ));
        }
        return Ok(trimmed.to_owned());
    }
    if trimmed.starts_with('{') {
        return Ok(trimmed.to_owned());
    }
    Err(StepError::InvalidHttpUrl(
        "must start with https:// or a template placeholder",
    ))
}

pub(super) fn is_http_token_char(c: char) -> bool {
    c.is_ascii_alphanumeric()
        || matches!(
            c,
            '!' | '#'
                | '$'
                | '%'
                | '&'
                | '\''
                | '*'
                | '+'
                | '-'
                | '.'
                | '^'
                | '_'
                | '`'
                | '|'
                | '~'
        )
}

pub(super) fn validate_webhook_header(required: bool, raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        if required {
            return Err(String::new());
        }
        return Ok(String::new());
    }
    if trimmed.len() > 128 || !trimmed.chars().all(is_http_token_char) {
        return Err(trimmed.to_owned());
    }
    Ok(trimmed.to_ascii_lowercase())
}

pub(super) fn validate_webhook_timestamp_header(
    algorithm: WebhookSignatureAlgorithm,
    raw: &str,
) -> Result<String, String> {
    let trimmed = raw.trim();
    if algorithm != WebhookSignatureAlgorithm::HmacSha256Timestamp || trimmed.is_empty() {
        return Ok(String::new());
    }
    if trimmed.len() > 128 || !trimmed.chars().all(is_http_token_char) {
        return Err(trimmed.to_owned());
    }
    Ok(trimmed.to_ascii_lowercase())
}

pub(super) fn parse_http_headers(raw: &str) -> Result<Vec<(String, String)>, StepError> {
    let mut headers = Vec::new();
    for line in raw.lines() {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        if headers.len() >= MAX_HTTP_HEADERS {
            return Err(StepError::InvalidHttpHeader(Bilingual::new(
                format!("at most {MAX_HTTP_HEADERS} headers are allowed"),
                format!("au plus {MAX_HTTP_HEADERS} en-têtes sont autorisés"),
            )));
        }
        let Some((raw_name, raw_value)) = line.split_once(':') else {
            return Err(StepError::InvalidHttpHeader(Bilingual::new(
                format!("`{line}` must use `Name: Value` format"),
                format!("`{line}` doit être écrit `Nom: Valeur`"),
            )));
        };
        let name = raw_name.trim();
        let value = raw_value.trim();
        if name.is_empty() || !name.chars().all(is_http_token_char) {
            return Err(StepError::InvalidHttpHeader(Bilingual::new(
                format!("`{name}` is not a valid header name"),
                format!("`{name}` n'est pas un nom d'en-tête valide"),
            )));
        }
        let lower = name.to_ascii_lowercase();
        if matches!(
            lower.as_str(),
            "host"
                | "content-length"
                | "transfer-encoding"
                | "connection"
                | "te"
                | "upgrade"
                | "keep-alive"
                | "trailer"
        ) || lower.starts_with("proxy-")
        {
            return Err(StepError::InvalidHttpHeader(Bilingual::new(
                format!("header `{name}` is managed automatically and cannot be overridden"),
                format!("l'en-tête `{name}` est géré automatiquement et ne peut pas être remplacé"),
            )));
        }
        if value.chars().any(|c| c.is_control() && c != '\t') {
            return Err(StepError::InvalidHttpHeader(Bilingual::new(
                format!("header `{name}` contains invalid control characters"),
                format!("l'en-tête `{name}` contient des caractères de contrôle non valides"),
            )));
        }
        headers.push((name.to_owned(), value.to_owned()));
    }
    Ok(headers)
}

pub(super) fn parse_http_query(raw: &str) -> Result<Vec<(String, String)>, StepError> {
    let mut query = Vec::new();
    for line in raw.lines() {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        if query.len() >= MAX_HTTP_QUERY_PARAMETERS {
            return Err(StepError::InvalidHttpQuery(Bilingual::new(
                format!("at most {MAX_HTTP_QUERY_PARAMETERS} parameters are allowed"),
                format!("au plus {MAX_HTTP_QUERY_PARAMETERS} paramètres sont autorisés"),
            )));
        }
        let Some((raw_name, raw_value)) = line.split_once('=') else {
            return Err(StepError::InvalidHttpQuery(Bilingual::new(
                format!("`{line}` must use `name=value` format"),
                format!("`{line}` doit être écrit `nom=valeur`"),
            )));
        };
        let name = raw_name.trim();
        let value = raw_value.trim();
        if name.is_empty()
            || name.chars().count() > 128
            || name
                .chars()
                .any(|c| c.is_whitespace() || c.is_control() || c == '&' || c == '=')
        {
            return Err(StepError::InvalidHttpQuery(Bilingual::new(
                format!("`{name}` is not a valid parameter name"),
                format!("`{name}` n'est pas un nom de paramètre valide"),
            )));
        }
        if value.chars().count() > MAX_HTTP_QUERY_VALUE_LEN
            || value.chars().any(|c| c.is_control() && c != '\t')
        {
            return Err(StepError::InvalidHttpQuery(Bilingual::new(
                format!("`{name}` has an invalid value"),
                format!("`{name}` a une valeur non valide"),
            )));
        }
        query.push((name.to_owned(), value.to_owned()));
    }
    Ok(query)
}

/// Accepts `😀`, `name:id`, `<:name:id>` and `<a:name:id>`.
pub(crate) fn parse_emoji(value: &str) -> Result<EmojiRef, StepError> {
    let invalid = || StepError::InvalidEmoji(value.to_owned());
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Err(invalid());
    }

    if trimmed.contains(':') {
        let (animated, inner) = match trimmed
            .strip_prefix('<')
            .and_then(|rest| rest.strip_suffix('>'))
        {
            Some(inner) => match inner.strip_prefix("a:") {
                Some(rest) => (true, rest),
                None => (false, inner),
            },
            None => (false, trimmed),
        };
        let inner = inner.strip_prefix(':').unwrap_or(inner);
        let (name, id) = inner.split_once(':').ok_or_else(invalid)?;
        let name_valid = (2..=32).contains(&name.len())
            && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_');
        if !name_valid {
            return Err(invalid());
        }
        let id = parse_id(id).map_err(|_| invalid())?;
        return Ok(EmojiRef::Custom {
            name: name.to_owned(),
            id,
            animated,
        });
    }

    // `1️⃣` is the digit itself, enclosed in a keycap.
    let keycap = trimmed
        .strip_suffix('\u{20e3}')
        .map(|key| key.trim_end_matches('\u{fe0f}'))
        .is_some_and(|key| key.len() == 1 && key.bytes().all(|b| b.is_ascii_digit()));
    let looks_like_text = !keycap
        && trimmed
            .chars()
            .any(|c| c.is_ascii_alphanumeric() || c.is_whitespace());
    if looks_like_text || trimmed.len() > 64 {
        return Err(invalid());
    }
    Ok(EmojiRef::Unicode(trimmed.to_owned()))
}
