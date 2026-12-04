//! The embed footer watermark of Free bots (docs/v1-blueprint.md, workstream D).
//!
//! The runtime applies it to every message a Free bot sends, after the last
//! placeholders are filled in; the editor's preview applies the same rule
//! (`web/src/blocks/watermark.ts`), checked against the same fixtures.

use crate::compile::{MAX_EMBED_FOOTER_TEXT_LEN, MAX_EMBED_TOTAL_LEN};
use crate::run::{RenderedEmbed, RenderedEmbedFooter, truncate_chars};

/// The footer text that advertises Disblock.
pub const WATERMARK_TEXT: &str = "Made with Disblock";

/// Between a footer's own text and [`WATERMARK_TEXT`].
const SEPARATOR: &str = " · ";

/// Adds [`WATERMARK_TEXT`] to the footer of the last embed: as the footer,
/// with `icon_url`, when it has none; after its text otherwise, keeping its
/// own icon. The footer's own text is cut so the footer stays within 2,048
/// characters and the message's embeds within 6,000. When even the bare mark
/// does not fit, the embeds are left as they are: the watermark never makes a
/// message fail.
pub fn apply_watermark(embeds: &mut [RenderedEmbed], icon_url: Option<&str>) {
    let Some((last, others)) = embeds.split_last_mut() else {
        return;
    };
    let footer_chars = last
        .footer
        .as_ref()
        .map_or(0, |footer| footer.text.chars().count());
    let used = others.iter().map(rendered_embed_chars).sum::<usize>() + rendered_embed_chars(last)
        - footer_chars;
    let budget = MAX_EMBED_TOTAL_LEN
        .saturating_sub(used)
        .min(MAX_EMBED_FOOTER_TEXT_LEN);
    let mark = WATERMARK_TEXT.chars().count();
    if budget < mark {
        return;
    }
    let icon_url = icon_url.map(str::to_owned);
    let Some(footer) = &mut last.footer else {
        last.footer = Some(RenderedEmbedFooter {
            text: WATERMARK_TEXT.to_owned(),
            icon_url,
        });
        return;
    };
    let room = budget.saturating_sub(mark + SEPARATOR.chars().count());
    let own = truncate_chars(footer.text.trim_end(), room);
    let own = own.trim_end();
    footer.text = if own.is_empty() {
        WATERMARK_TEXT.to_owned()
    } else {
        format!("{own}{SEPARATOR}{WATERMARK_TEXT}")
    };
    if footer.icon_url.is_none() {
        footer.icon_url = icon_url;
    }
}

/// The characters Discord counts towards an embed's 6,000-character budget.
fn rendered_embed_chars(embed: &RenderedEmbed) -> usize {
    let count = |text: &str| text.chars().count();
    embed.title.as_deref().map_or(0, count)
        + embed.description.as_deref().map_or(0, count)
        + embed
            .author
            .as_ref()
            .map_or(0, |author| count(&author.name))
        + embed
            .footer
            .as_ref()
            .map_or(0, |footer| count(&footer.text))
        + embed
            .fields
            .iter()
            .map(|field| count(&field.name) + count(&field.value))
            .sum::<usize>()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::run::RenderedEmbedField;
    use serde_json::Value as Json;

    const FIXTURES: &str = include_str!("../fixtures/watermark.json");

    fn text(spec: &Json) -> String {
        match spec {
            Json::String(text) => text.clone(),
            Json::Array(parts) => parts
                .iter()
                .map(|part| match part {
                    Json::String(text) => text.clone(),
                    Json::Array(repeat) => {
                        let piece = repeat[0].as_str().expect("repeated text");
                        let times = repeat[1].as_u64().expect("repeat count");
                        piece.repeat(usize::try_from(times).expect("small count"))
                    }
                    other => panic!("unexpected text part {other}"),
                })
                .collect(),
            other => panic!("unexpected text {other}"),
        }
    }

    fn embed(spec: &Json) -> RenderedEmbed {
        RenderedEmbed {
            title: spec.get("title").map(text),
            description: spec.get("description").map(text),
            footer: spec.get("footer").map(|footer| RenderedEmbedFooter {
                text: text(&footer["text"]),
                icon_url: footer.get("icon_url").map(text),
            }),
            fields: spec.get("fields").map_or_else(Vec::new, |fields| {
                fields
                    .as_array()
                    .expect("fields")
                    .iter()
                    .map(|field| RenderedEmbedField {
                        name: text(&field["name"]),
                        value: text(&field["value"]),
                        inline: false,
                    })
                    .collect()
            }),
            ..RenderedEmbed::default()
        }
    }

    fn embeds(spec: &Json) -> Vec<RenderedEmbed> {
        spec.as_array().expect("embeds").iter().map(embed).collect()
    }

    #[test]
    fn matches_the_shared_fixtures() {
        let fixtures: Json = serde_json::from_str(FIXTURES).expect("valid fixtures");
        let cases = fixtures["cases"].as_array().expect("cases");
        assert!(cases.len() >= 10);
        for case in cases {
            let name = case["name"].as_str().expect("case name");
            let mut sent = embeds(&case["embeds"]);
            apply_watermark(&mut sent, case["icon_url"].as_str());
            assert_eq!(sent, embeds(&case["expected"]), "{name}");
            let total = sent.iter().map(rendered_embed_chars).sum::<usize>();
            assert!(total <= MAX_EMBED_TOTAL_LEN, "{name}: {total} characters");
            for footer in sent.iter().filter_map(|embed| embed.footer.as_ref()) {
                assert!(
                    footer.text.chars().count() <= MAX_EMBED_FOOTER_TEXT_LEN,
                    "{name}"
                );
            }
        }
    }

    #[test]
    fn counts_every_part_discord_counts() {
        let embed = RenderedEmbed {
            title: Some("ab".to_owned()),
            description: Some("cde".to_owned()),
            author: Some(crate::run::RenderedEmbedAuthor {
                name: "fg".to_owned(),
                url: Some("https://example.com/not-counted".to_owned()),
                icon_url: None,
            }),
            footer: Some(RenderedEmbedFooter {
                text: "hé".to_owned(),
                icon_url: None,
            }),
            fields: vec![RenderedEmbedField {
                name: "i".to_owned(),
                value: "jk".to_owned(),
                inline: true,
            }],
            ..RenderedEmbed::default()
        };
        assert_eq!(rendered_embed_chars(&embed), 12);
    }
}
