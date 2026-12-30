//! The watermark of Free bots (docs/v1-blueprint.md, workstream D): the footer of
//! the last embed, or a line in small text at the end of a layout.
//!
//! The runtime applies it to every message a Free bot sends, after the last
//! placeholders are filled in; the editor's preview applies the same rule
//! (`web/src/blocks/watermark.ts`), checked against the same fixtures.

use crate::compile::{MAX_EMBED_TOTAL_LEN, MAX_LAYOUT_COMPONENTS, MAX_LAYOUT_TEXT_LEN};
use crate::run::{MessagePayload, RenderedComponentRow, RenderedEmbed, RenderedEmbedFooter};

/// The footer text that advertises Disblock.
pub const WATERMARK_TEXT: &str = "Made with Disblock";

/// The mark of a layout, which has no footer: a last line in Discord's small text.
pub const LAYOUT_WATERMARK: &str = "-# Made with Disblock";

/// Adds [`LAYOUT_WATERMARK`] as the last component of a layout. When the message
/// has no room left for it, the layout is left as it is: the watermark never makes
/// a message fail.
pub fn apply_layout_watermark(message: &mut MessagePayload) {
    let content = message.content.as_deref();
    let count = usize::from(content.is_some())
        + message.attachments.len()
        + message
            .components
            .iter()
            .map(RenderedComponentRow::count)
            .sum::<usize>();
    let chars = content.map_or(0, |text| text.chars().count())
        + message
            .components
            .iter()
            .map(RenderedComponentRow::text_len)
            .sum::<usize>();
    if count < MAX_LAYOUT_COMPONENTS
        && chars + LAYOUT_WATERMARK.chars().count() <= MAX_LAYOUT_TEXT_LEN
    {
        message
            .components
            .push(RenderedComponentRow::Text(LAYOUT_WATERMARK.to_owned()));
    }
}

/// Adds [`WATERMARK_TEXT`], with `icon_url`, as the footer of the last embed.
/// A footer with a text of its own replaces the mark and is left as it is; one
/// whose text is blank gets the mark and keeps its own icon. When the mark does
/// not fit in the message's 6,000 characters, the embeds are left as they are:
/// the watermark never makes a message fail.
pub fn apply_watermark(embeds: &mut [RenderedEmbed], icon_url: Option<&str>) {
    let used = embeds.iter().map(rendered_embed_chars).sum::<usize>();
    let Some(last) = embeds.last_mut() else {
        return;
    };
    let blank = match &last.footer {
        Some(footer) if !footer.text.trim().is_empty() => return,
        Some(footer) => footer.text.chars().count(),
        None => 0,
    };
    if used - blank + WATERMARK_TEXT.chars().count() > MAX_EMBED_TOTAL_LEN {
        return;
    }
    let own_icon = last.footer.take().and_then(|footer| footer.icon_url);
    last.footer = Some(RenderedEmbedFooter {
        text: WATERMARK_TEXT.to_owned(),
        icon_url: own_icon.or_else(|| icon_url.map(str::to_owned)),
    });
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
    use crate::compile::MAX_EMBED_FOOTER_TEXT_LEN;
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
    fn matches_the_shared_layout_fixtures() {
        let fixtures: Json = serde_json::from_str(FIXTURES).expect("valid fixtures");
        let cases = fixtures["layouts"].as_array().expect("layouts");
        assert!(cases.len() >= 7);
        for case in cases {
            let name = case["name"].as_str().expect("case name");
            let number = |field: &str| {
                usize::try_from(case.get(field).and_then(Json::as_u64).unwrap_or(0))
                    .expect("small count")
            };
            let texts = case.get("texts").and_then(Json::as_array);
            let mut components: Vec<_> = texts
                .into_iter()
                .flatten()
                .map(|spec| RenderedComponentRow::Text(text(spec)))
                .chain(std::iter::repeat_n(
                    RenderedComponentRow::Separator {
                        line: true,
                        large: false,
                    },
                    number("separators"),
                ))
                .collect();
            if case.get("in_container").and_then(Json::as_bool) == Some(true) {
                components = vec![RenderedComponentRow::Container {
                    color: None,
                    spoiler: false,
                    components,
                }];
            }
            let file = crate::run::RenderedAttachment {
                filename: "a.txt".to_owned(),
                content: crate::run::AttachmentContent::Text("a".to_owned()),
            };
            let sent = MessagePayload {
                content: case.get("content").map(text),
                components,
                attachments: vec![file; number("files")],
                layout: true,
                ..MessagePayload::default()
            };
            let mut marked = sent.clone();
            apply_layout_watermark(&mut marked);
            let mut expected = sent;
            if case["marked"].as_bool().expect("marked") {
                expected
                    .components
                    .push(RenderedComponentRow::Text(LAYOUT_WATERMARK.to_owned()));
            }
            assert_eq!(marked, expected, "{name}");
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
