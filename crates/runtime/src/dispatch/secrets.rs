//! The environment's encrypted secrets, decrypted only for the effects that
//! reference them, right before an outbound request.

use std::collections::{BTreeMap, BTreeSet};

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as BASE64;
use disblock_program::{Bilingual, Effect};

use crate::BotContext;

/// Decrypts reusable bot secrets only for the names referenced in an outbound HTTP header or
/// body. It is intentionally not part of `Context` or `Execution`: the program planner, saved
/// versions, trace log, and Discord effects therefore never receive plaintext.
#[derive(Default)]
pub(super) struct SecretResolver {
    pub(super) values: BTreeMap<String, String>,
}

impl SecretResolver {
    pub(super) async fn for_effects(
        bot: &BotContext,
        effects: &[Effect],
    ) -> Result<Self, Bilingual> {
        let names = secret_names_for_effects(effects)?;
        if names.is_empty() {
            return Ok(Self::default());
        }

        let names: Vec<String> = names.into_iter().collect();
        let rows = sqlx::query!(
            "SELECT name, secret_nonce, secret_ciphertext
             FROM bot_secrets
             WHERE environment_id = $1 AND name = ANY($2)",
            bot.environment_id,
            &names,
        )
        .fetch_all(&bot.db)
        .await
        .map_err(|error| {
            tracing::error!(bot = %bot.id, environment = %bot.environment_id, %error, "could not load HTTP secrets");
            Bilingual::new("could not load a configured secret", "impossible de charger un secret")
        })?;

        let mut values = BTreeMap::new();
        for row in rows {
            let (name, nonce, ciphertext) = (row.name, row.secret_nonce, row.secret_ciphertext);
            let secret = bot
                .cipher
                .open_bot_secret(bot.environment_id, &name, &nonce, &ciphertext)
                .map_err(|error| {
                    tracing::error!(bot = %bot.id, secret = %name, %error, "could not decrypt HTTP secret");
                    Bilingual::new("could not decrypt a configured secret", "impossible de déchiffrer un secret")
                })?;
            values.insert(name, secret);
        }
        Ok(Self { values })
    }

    pub(super) fn render(&self, template: &str) -> Result<String, Bilingual> {
        let mut output = String::with_capacity(template.len());
        let mut remaining = template;
        while let Some(start) = remaining.find("{secret:") {
            output.push_str(&remaining[..start]);
            let placeholder = &remaining[start + "{secret:".len()..];
            let Some(end) = placeholder.find('}') else {
                return Err(Bilingual::new(
                    "secret placeholder is missing its closing }",
                    "il manque le } final d'un placeholder de secret",
                ));
            };
            let name = &placeholder[..end];
            if !is_secret_name(name) {
                return Err(Bilingual::new(
                    "secret placeholder has an invalid name",
                    "un placeholder de secret a un nom non valide",
                ));
            }
            let value = self.values.get(name).ok_or_else(|| {
                Bilingual::new(
                    format!("secret `{name}` is not configured"),
                    format!("le secret `{name}` n'est pas configuré"),
                )
            })?;
            output.push_str(value);
            remaining = &placeholder[end + 1..];
        }
        output.push_str(remaining);
        Ok(output)
    }

    pub(super) fn render_header(&self, name: &str, value: &str) -> Result<String, Bilingual> {
        // The planner turns Basic credentials into an Authorization header before this runtime
        // sees them. Decode that one transport representation, resolve the placeholder, then
        // encode it again so `{secret:name}` works for both Bearer and Basic auth blocks.
        if let Some(credentials) = basic_authorization_credentials(name, value)
            && credentials.contains("{secret:")
        {
            return Ok(format!(
                "Basic {}",
                BASE64.encode(self.render(&credentials)?)
            ));
        }
        self.render(value)
    }

    /// Hide every secret from an error before it is saved.
    pub(super) fn redact(&self, error: &Bilingual) -> Bilingual {
        Bilingual::new(self.redact_text(&error.en), self.redact_text(&error.fr))
    }

    pub(super) fn redact_text(&self, text: &str) -> String {
        let mut redacted = text.to_owned();
        let mut values: Vec<&str> = self.values.values().map(String::as_str).collect();
        values.sort_unstable_by_key(|value| std::cmp::Reverse(value.len()));
        for value in values {
            redacted = redacted.replace(value, "[secret redacted]");
        }
        // Even a configuration error should not carry an unresolved template into an
        // execution log, because it advertises a secret name unnecessarily.
        while let Some(start) = redacted.find("{secret:") {
            let Some(end) = redacted[start..].find('}') else {
                redacted.replace_range(start.., "[secret redacted]");
                break;
            };
            redacted.replace_range(start..start + end + 1, "[secret redacted]");
        }
        redacted
    }
}

/// Secret interpolation deliberately excludes URLs and query values. Both can be copied into
/// network, proxy, and request-error logs outside our redaction boundary. Authentication is
/// already compiled into an `Authorization` header, so headers cover Bearer and Basic auth.
pub(super) fn secret_names_for_effects(effects: &[Effect]) -> Result<BTreeSet<String>, Bilingual> {
    let mut names = BTreeSet::new();
    for effect in effects {
        collect_effect_secret_names(effect, &mut names)?;
    }
    Ok(names)
}

pub(super) fn collect_effect_secret_names(
    effect: &Effect,
    names: &mut BTreeSet<String>,
) -> Result<(), Bilingual> {
    match effect {
        Effect::HttpRequest {
            url,
            query,
            headers,
            body,
            ..
        } => {
            if url.contains("{secret:") || query.iter().any(|(_, value)| value.contains("{secret:"))
            {
                return Err(Bilingual::new(
                    "secrets may only be used in HTTP headers or bodies, never URLs or query parameters",
                    "les secrets ne s'utilisent que dans les en-têtes ou le corps HTTP, jamais dans l'URL ni ses paramètres",
                ));
            }
            for (name, value) in headers {
                collect_header_secret_names(name, value, names)?;
            }
            if let Some(body) = body {
                collect_template_secret_names(body, names)?;
            }
            Ok(())
        }
        Effect::MeasureDuration { effects, .. } | Effect::Parallel { effects } => {
            for effect in effects {
                collect_effect_secret_names(effect, names)?;
            }
            Ok(())
        }
        Effect::Retry { effect, .. } | Effect::ActionTimeout { effect, .. } => {
            collect_effect_secret_names(effect, names)
        }
        _ => Ok(()),
    }
}

pub(super) fn collect_header_secret_names(
    name: &str,
    value: &str,
    names: &mut BTreeSet<String>,
) -> Result<(), Bilingual> {
    if let Some(credentials) = basic_authorization_credentials(name, value)
        && credentials.contains("{secret:")
    {
        return collect_template_secret_names(&credentials, names);
    }
    collect_template_secret_names(value, names)
}

pub(super) fn basic_authorization_credentials(name: &str, value: &str) -> Option<String> {
    if !name.eq_ignore_ascii_case("authorization") {
        return None;
    }
    let encoded = value.strip_prefix("Basic ")?;
    let decoded = BASE64.decode(encoded).ok()?;
    String::from_utf8(decoded).ok()
}

pub(super) fn collect_template_secret_names(
    template: &str,
    names: &mut BTreeSet<String>,
) -> Result<(), Bilingual> {
    let mut remaining = template;
    while let Some(start) = remaining.find("{secret:") {
        let placeholder = &remaining[start + "{secret:".len()..];
        let Some(end) = placeholder.find('}') else {
            return Err(Bilingual::new(
                "secret placeholder is missing its closing }",
                "il manque le } final d'un placeholder de secret",
            ));
        };
        let name = &placeholder[..end];
        if !is_secret_name(name) {
            return Err(Bilingual::new(
                "secret placeholder has an invalid name",
                "un placeholder de secret a un nom non valide",
            ));
        }
        names.insert(name.to_owned());
        remaining = &placeholder[end + 1..];
    }
    Ok(())
}

pub(super) fn is_secret_name(name: &str) -> bool {
    let mut bytes = name.bytes();
    matches!(bytes.next(), Some(first) if first.is_ascii_lowercase())
        && name.len() <= 64
        && bytes.all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'_')
}
