//! Text transforms and parsers for IDs, mentions, emails and URLs.

pub(super) fn capitalize(value: &str) -> String {
    let mut chars = value.chars();
    match chars.next() {
        Some(first) => first.to_uppercase().collect::<String>() + chars.as_str(),
        None => String::new(),
    }
}

pub(super) fn title_case(value: &str) -> String {
    let mut word_start = true;
    value
        .chars()
        .flat_map(|ch| {
            let output: String = if word_start && ch.is_alphabetic() {
                word_start = false;
                ch.to_uppercase().collect()
            } else {
                if !ch.is_alphanumeric() {
                    word_start = true;
                }
                ch.to_lowercase().collect()
            };
            output.chars().collect::<Vec<_>>()
        })
        .collect()
}

/// Makes every replacement in one pass, so that none changes what another one wrote. The longest
/// text wins where several match, whatever their order. Stops once `max_chars` are written.
pub(super) fn replace_many(
    source: &str,
    replacements: &[(String, String)],
    max_chars: usize,
) -> String {
    let mut wanted: Vec<_> = replacements
        .iter()
        .filter(|(from, _)| !from.is_empty())
        .collect();
    wanted.sort_by_key(|(from, _)| std::cmp::Reverse(from.len()));
    let mut out = String::new();
    let mut written = 0;
    let mut rest = source;
    while let Some(ch) = rest.chars().next().filter(|_| written < max_chars) {
        if let Some((from, to)) = wanted.iter().find(|(from, _)| rest.starts_with(from)) {
            out.push_str(to);
            written += to.chars().count();
            rest = &rest[from.len()..];
        } else {
            out.push(ch);
            written += 1;
            rest = &rest[ch.len_utf8()..];
        }
    }
    out
}

/// The text between the first `start` and the next `end`, or nothing when one is missing. An empty
/// `start` is the beginning of the text, an empty `end` its end.
pub(super) fn between<'a>(text: &'a str, start: &str, end: &str) -> &'a str {
    let Some((_, rest)) = text.split_once(start) else {
        return "";
    };
    if end.is_empty() {
        return rest;
    }
    rest.split_once(end).map_or("", |(found, _)| found)
}

pub(super) fn url_encode(value: &str) -> String {
    let mut out = String::new();
    for byte in value.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'~') {
            out.push(char::from(byte));
        } else {
            use std::fmt::Write;
            let _ = write!(out, "%{byte:02X}");
        }
    }
    out
}

pub(super) fn url_decode(value: &str) -> String {
    let mut bytes = Vec::with_capacity(value.len());
    let raw = value.as_bytes();
    let mut index = 0;
    while index < raw.len() {
        if raw[index] == b'%' && index + 2 < raw.len() {
            let hex = std::str::from_utf8(&raw[index + 1..index + 3]).ok();
            if let Some(parsed) = hex.and_then(|hex| u8::from_str_radix(hex, 16).ok()) {
                bytes.push(parsed);
                index += 3;
                continue;
            }
        }
        bytes.push(if raw[index] == b'+' { b' ' } else { raw[index] });
        index += 1;
    }
    String::from_utf8_lossy(&bytes).into_owned()
}

pub(super) fn escape_markdown(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for ch in value.chars() {
        if matches!(ch, '\\' | '*' | '_' | '~' | '`' | '|' | '>' | '[' | ']') {
            out.push('\\');
        }
        out.push(ch);
    }
    out
}

pub(super) fn strip_mentions(value: &str) -> String {
    value
        .replace("@everyone", "everyone")
        .replace("@here", "here")
        .replace("<@", "<@\u{200B}")
        .replace("<@&", "<@&\u{200B}")
        .replace("<#", "<#\u{200B}")
}

pub(super) fn escape_mentions(value: &str) -> String {
    value.replace('@', "@\u{200b}")
}

pub(super) fn strip_markdown(value: &str) -> String {
    value
        .chars()
        .filter(|ch| !matches!(ch, '*' | '_' | '~' | '`' | '|' | '>' | '[' | ']'))
        .collect()
}

pub(super) fn sanitize_text(value: &str) -> String {
    value
        .chars()
        .filter(|ch| !ch.is_control() || matches!(ch, '\n' | '\t'))
        .collect::<String>()
        .trim()
        .to_owned()
}

/// Parse a Discord snowflake ID or mention (`<@id>`, `<@!id>`, `<@&id>`, `<#id>`).
/// If multiple comma-separated IDs are passed from a multi-select menu, uses the first.
pub(super) fn parse_snowflake_or_mention(value: &str) -> Option<u64> {
    let first = value.split(',').next().unwrap_or(value).trim();
    let inner = first
        .strip_prefix('<')
        .and_then(|rest| rest.strip_suffix('>'))
        .unwrap_or(first);
    let digits = inner
        .strip_prefix("@!")
        .or_else(|| inner.strip_prefix("@&"))
        .or_else(|| inner.strip_prefix('@'))
        .or_else(|| inner.strip_prefix('#'))
        .unwrap_or(inner);
    ((17..=20).contains(&digits.len()) && digits.bytes().all(|byte| byte.is_ascii_digit()))
        .then(|| digits.parse::<u64>().ok())
        .flatten()
        .filter(|id| *id != 0)
}

/// Validate a raw Discord snowflake ID, without accepting a mention or a list.
pub(super) fn is_raw_snowflake_id(value: &str) -> bool {
    let value = value.trim();
    (17..=20).contains(&value.len())
        && value.bytes().all(|byte| byte.is_ascii_digit())
        && value.bytes().any(|byte| byte != b'0')
}

pub(super) fn is_email(value: &str) -> bool {
    let value = value.trim();
    let Some((local, domain)) = value.rsplit_once('@') else {
        return false;
    };
    !local.is_empty()
        && local.len() <= 64
        && local
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b".!#$%&'*+/=?^_`{|}~-".contains(&byte))
        && domain.split('.').count() >= 2
        && domain.split('.').all(|label| {
            !label.is_empty()
                && label.len() <= 63
                && !label.starts_with('-')
                && !label.ends_with('-')
                && label
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
        })
}

pub(super) fn is_http_url(value: &str) -> bool {
    let value = value.trim();
    if value.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return false;
    }
    let Some(authority) = value
        .strip_prefix("https://")
        .or_else(|| value.strip_prefix("http://"))
    else {
        return false;
    };
    let authority = authority.split(['/', '?', '#']).next().unwrap_or("");
    !authority.is_empty() && !authority.contains('@') && !authority.starts_with(':')
}

pub(crate) fn truncate_chars(text: &str, max_chars: usize) -> String {
    match text.char_indices().nth(max_chars) {
        Some((cut, _)) => text[..cut].to_owned(),
        None => text.to_owned(),
    }
}

/// Avoid leaking legacy server-scoped secrets through a diagnostic log.
pub(super) fn redact_server_templates(template: &str) -> String {
    let mut redacted = String::with_capacity(template.len());
    let mut remaining = template;
    while let Some(start) = remaining.find("{server:") {
        redacted.push_str(&remaining[..start]);
        let placeholder = &remaining[start..];
        let Some(end) = placeholder.find('}') else {
            redacted.push_str(placeholder);
            return redacted;
        };
        redacted.push_str("[server value redacted]");
        remaining = &placeholder[end + 1..];
    }
    redacted.push_str(remaining);
    redacted
}
