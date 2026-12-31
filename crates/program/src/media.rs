//! Images of the owner's Cloud. A program names them `media:<id>`, never by an
//! address: whoever sends the message looks them up, and checks their owner.

use std::collections::BTreeSet;

use serde_json::Value;

use crate::model::Program;

/// Before the id of an image of the Cloud, where an address could stand.
pub const MEDIA_SCHEME: &str = "media:";
const ID_LEN: usize = 36;

/// The id in `media:<id>`, a lowercase UUID; `None` for any other text.
#[must_use]
pub fn media_id(address: &str) -> Option<&str> {
    address
        .trim()
        .strip_prefix(MEDIA_SCHEME)
        .filter(|id| is_id(id))
}

fn is_id(id: &str) -> bool {
    id.len() == ID_LEN
        && id.bytes().enumerate().all(|(at, byte)| match at {
            8 | 13 | 18 | 23 => byte == b'-',
            _ => matches!(byte, b'0'..=b'9' | b'a'..=b'f'),
        })
}

impl Program {
    /// The ids of the images of the Cloud written anywhere in the program.
    ///
    /// A bot only shows these: an id that comes from a member, a variable or
    /// a web page while it runs is not one its owner chose.
    #[must_use]
    pub fn media_ids(&self) -> BTreeSet<String> {
        let mut ids = BTreeSet::new();
        if let Ok(program) = serde_json::to_value(self) {
            collect(&program, &mut ids);
        }
        ids
    }
}

fn collect(value: &Value, ids: &mut BTreeSet<String>) {
    match value {
        Value::String(text) => ids.extend(
            text.split(MEDIA_SCHEME)
                .skip(1)
                .filter_map(|rest| rest.get(..ID_LEN))
                .filter(|id| is_id(id))
                .map(str::to_owned),
        ),
        Value::Array(items) => items.iter().for_each(|item| collect(item, ids)),
        Value::Object(fields) => fields.values().for_each(|field| collect(field, ids)),
        Value::Null | Value::Bool(_) | Value::Number(_) => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ID: &str = "0b9a3c52-7d4e-4f7a-9c1d-2e5f60718293";

    #[test]
    fn reads_only_whole_ids() {
        assert_eq!(media_id(&format!(" media:{ID} ")), Some(ID));
        for other in [
            "https://example.com/a.png".to_owned(),
            ID.to_owned(),
            "media:".to_owned(),
            format!("media:{ID}0"),
            format!("media:{}", ID.to_uppercase()),
            format!("media:{}", ID.replace('-', "0")),
            "media:../../../../../../../../../etc/pass".to_owned(),
        ] {
            assert_eq!(media_id(&other), None, "{other}");
        }
    }

    #[test]
    fn finds_every_image_of_a_program() {
        let other = ID.replace('0', "1");
        let program: Program = serde_json::from_value(serde_json::json!({
            "handlers": [{
                "trigger": { "type": "slash_command", "name": "hi", "description": "Hi" },
                "actions": [{
                    "type": "reply",
                    "content": "media:nothing",
                    "embeds": [{ "image_url": format!("media:{ID}") }]
                }]
            }],
            "canvases": [{
                "id": "a", "name": "A", "width": 100, "height": 100,
                "args": [{ "name": "photo", "kind": "image", "default": format!("media:{other}") }]
            }]
        }))
        .expect("a program");
        assert_eq!(program.media_ids(), BTreeSet::from([ID.to_owned(), other]));
    }
}
