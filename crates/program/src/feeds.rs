//! Bounded XML trees and the shared RSS 2.0 / Atom entry format.
use crate::{RunError, Value};
use roxmltree::{Document, Node, ParsingOptions};
use std::collections::BTreeMap;

pub const MAX_BYTES: usize = 512 * 1024;
const MAX_DEPTH: usize = 32;

fn document(xml: &str) -> Result<Document<'_>, RunError> {
    if xml.len() > MAX_BYTES {
        return Err(RunError::InvalidXml);
    }
    let doc = Document::parse_with_options(
        xml,
        ParsingOptions {
            allow_dtd: false,
            nodes_limit: 12000,
            ..Default::default()
        },
    )
    .map_err(|_| RunError::InvalidXml)?;
    if doc
        .descendants()
        .any(|n| n.ancestors().take(MAX_DEPTH + 2).count() > MAX_DEPTH + 1)
    {
        return Err(RunError::InvalidXml);
    }
    Ok(doc)
}

fn tree(n: Node<'_, '_>, xml: &str) -> Value {
    let raw = &xml[n.range().start + 1..];
    let name = raw
        .split([' ', '\n', '\t', '\r', '/', '>'])
        .next()
        .unwrap_or_default();
    let mut attrs: BTreeMap<_, _> = n
        .attributes()
        .map(|a| {
            (
                xml[a.range_qname()].to_owned(),
                Value::Text(a.value().to_owned()),
            )
        })
        .collect();
    for ns in n.namespaces() {
        if n.parent_element()
            .and_then(|p| p.lookup_namespace_uri(ns.name()))
            != Some(ns.uri())
        {
            let key = ns
                .name()
                .map_or_else(|| "xmlns".to_owned(), |prefix| format!("xmlns:{prefix}"));
            attrs.insert(key, Value::Text(ns.uri().to_owned()));
        }
    }
    let children = n
        .children()
        .filter_map(|c| {
            if c.is_element() {
                Some(tree(c, xml))
            } else if c.is_text() {
                Some(Value::Text(c.text()?.to_owned()))
            } else {
                None
            }
        })
        .collect();
    Value::Object(BTreeMap::from([
        ("name".into(), Value::Text(name.into())),
        ("attributes".into(), Value::Object(attrs)),
        ("children".into(), Value::List(children)),
    ]))
}

pub fn parse_xml(xml: &str) -> Result<Value, RunError> {
    Ok(tree(document(xml)?.root_element(), xml))
}

fn name_ok(s: &str) -> bool {
    !s.is_empty()
        && !s.chars().any(|c| {
            c.is_whitespace()
                || c.is_control()
                || matches!(c, '<' | '>' | '&' | '=' | '/' | '"' | '\'' | '!' | '?')
        })
}

fn escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\r', "&#13;")
        .replace('\n', "&#10;")
        .replace('\t', "&#9;")
}

fn write_element(value: &Value, out: &mut String, depth: usize) -> Result<(), RunError> {
    if depth > MAX_DEPTH || out.len() > MAX_BYTES {
        return Err(RunError::InvalidXml);
    }
    let Value::Object(obj) = value else {
        return Err(RunError::InvalidXml);
    };
    let Some(Value::Text(name)) = obj.get("name") else {
        return Err(RunError::InvalidXml);
    };
    if !name_ok(name) {
        return Err(RunError::InvalidXml);
    }
    out.push('<');
    out.push_str(name);
    if let Some(attrs) = obj.get("attributes") {
        let Value::Object(attrs) = attrs else {
            return Err(RunError::InvalidXml);
        };
        for (k, v) in attrs {
            if !name_ok(k) || matches!(v, Value::Object(_) | Value::List(_)) {
                return Err(RunError::InvalidXml);
            }
            out.push(' ');
            out.push_str(k);
            out.push_str("=\"");
            out.push_str(&escape(&v.to_string()));
            out.push('"');
        }
    }
    out.push('>');
    if let Some(children) = obj.get("children") {
        let Value::List(children) = children else {
            return Err(RunError::InvalidXml);
        };
        for child in children {
            match child {
                Value::Object(_) => write_element(child, out, depth + 1)?,
                Value::List(_) => return Err(RunError::InvalidXml),
                _ => out.push_str(&escape(&child.to_string())),
            }
        }
    }
    out.push_str("</");
    out.push_str(name);
    out.push('>');
    Ok(())
}

pub fn stringify_xml(value: &Value) -> Result<String, RunError> {
    if value.size() > MAX_BYTES * 4 {
        return Err(RunError::InvalidXml);
    }
    let mut out = String::new();
    write_element(value, &mut out, 1)?;
    document(&out)?;
    Ok(out)
}

fn field(n: Node<'_, '_>, names: &[&str]) -> String {
    for name in names {
        if let Some(c) = n
            .children()
            .find(|c| c.is_element() && c.tag_name().name() == *name)
        {
            let text: String = c
                .descendants()
                .filter(Node::is_text)
                .filter_map(|n| n.text())
                .collect();
            if !text.trim().is_empty() {
                return text.trim().to_owned();
            }
        }
    }
    String::new()
}

fn link(n: Node<'_, '_>, rel: &str) -> String {
    n.children()
        .find(|c| c.has_tag_name("link") && c.attribute("rel").unwrap_or("alternate") == rel)
        .and_then(|c| c.attribute("href").or_else(|| c.text()))
        .unwrap_or_default()
        .trim()
        .to_owned()
}

#[derive(Debug)]
pub struct Feed {
    pub title: String,
    pub hub: String,
    pub topic: String,
    pub items: Vec<Value>,
}
impl Feed {
    #[must_use]
    pub fn value(self) -> Value {
        Value::Object(BTreeMap::from([
            ("title".into(), Value::Text(self.title)),
            ("hub".into(), Value::Text(self.hub)),
            ("topic".into(), Value::Text(self.topic)),
            ("items".into(), Value::List(self.items)),
        ]))
    }
}

pub fn parse_feed(xml: &str) -> Result<Feed, RunError> {
    let doc = document(xml)?;
    let root = doc.root_element();
    let (channel, tag) = if root.has_tag_name("rss") {
        (
            root.children()
                .find(|n| n.has_tag_name("channel"))
                .ok_or(RunError::InvalidFeed)?,
            "item",
        )
    } else if root.has_tag_name("feed") {
        (root, "entry")
    } else {
        return Err(RunError::InvalidFeed);
    };
    let items = channel
        .children()
        .filter(|n| n.has_tag_name(tag))
        .take(100)
        .map(|item| {
            let title = field(item, &["title"]);
            let url = link(item, "alternate");
            let published = field(item, &["pubDate", "published", "updated", "date"]);
            let description = field(item, &["description", "summary", "content", "encoded"]);
            let mut id = field(item, &["guid", "id"]);
            if id.is_empty() {
                id = if url.is_empty() {
                    format!("{title}\n{published}\n{description}")
                } else {
                    url.clone()
                };
            }
            let author = field(item, &["author", "creator"]);
            Value::Object(
                [
                    ("id", id),
                    ("title", title),
                    ("link", url),
                    ("published", published),
                    ("description", description),
                    ("author", author),
                ]
                .into_iter()
                .map(|(k, v)| (k.to_owned(), Value::Text(v)))
                .collect(),
            )
        })
        .collect();
    Ok(Feed {
        title: field(channel, &["title"]),
        hub: link(channel, "hub"),
        topic: link(channel, "self"),
        items,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn mixed_xml_preserves_order_and_escapes_values() {
        let xml =
            r#"<r xmlns:p="urn:p" a="&quot;">before<p:x>3 &amp; 4</p:x><![CDATA[<a>]]><p:x/></r>"#;
        let parsed = parse_xml(xml).unwrap();
        let encoded = stringify_xml(&parsed).unwrap();
        assert_eq!(parse_xml(&encoded).unwrap(), parsed);
        assert!(encoded.contains("&lt;a&gt;"));
        for bad in [
            "<!DOCTYPE a [<!ENTITY x 'boom'>]><a>&x;</a>",
            "<a>",
            "<a/><b/>",
        ] {
            assert!(parse_xml(bad).is_err());
        }
        assert!(parse_xml(&format!("{}{}", "<a>".repeat(40), "</a>".repeat(40))).is_err());
        assert!(
            stringify_xml(&Value::Object(BTreeMap::from([(
                "name".into(),
                Value::Text("x onload='1'".into())
            )])))
            .is_err()
        );
    }
    #[test]
    fn normalizes_rss_and_atom() {
        for xml in [
            r#"<rss xmlns:a="http://www.w3.org/2005/Atom"><channel><a:link rel="hub" href="https://hub.org"/><item><guid>001</guid><link>https://site.org</link></item></channel></rss>"#,
            r#"<feed xmlns="http://www.w3.org/2005/Atom"><link rel="hub" href="https://hub.org"/><entry><id>001</id><link href="https://site.org"/></entry></feed>"#,
        ] {
            let feed = parse_feed(xml).unwrap();
            assert_eq!(feed.hub, "https://hub.org");
            let Value::Object(item) = &feed.items[0] else {
                panic!()
            };
            assert_eq!(item["id"].to_string(), "001");
            assert_eq!(item["link"].to_string(), "https://site.org");
        }
        assert!(parse_feed("<html/>").is_err());
    }
}
