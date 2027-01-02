//! The cases the editor's simulator is tested with too, in `web/src/blocks/textConversions.test.ts`.

use serde::Deserialize;
use std::collections::BTreeMap;

use super::addresses::{url_parameter, url_part};
use super::encoding::{convert_base, decode_text, encode_text};
use super::entities::ENTITIES;
use super::hashing::{hash_text, sign_text};
use super::html::{decode_html, escape_html, html_to_markdown, markdown_to_html, strip_html};
use super::naming::{camel_case, kebab_case, remove_accents, slug, snake_case};
use super::text::{between, replace_many};
use crate::model::{HashAlgorithm, HmacAlgorithm, SignatureEncoding, TextBase, UrlPart};

type Replacements = Vec<(String, String)>;

#[derive(Deserialize)]
struct Page {
    name: String,
    html: String,
    markdown: String,
    text: String,
}

#[derive(Deserialize)]
struct Message {
    name: String,
    markdown: String,
    html: String,
}

#[derive(Deserialize)]
struct Cases {
    html: Vec<Page>,
    markdown: Vec<Message>,
    decode_html: Vec<(String, String)>,
    escape_html: Vec<(String, String)>,
    entities: BTreeMap<String, String>,
    encode: Vec<(TextBase, String, String)>,
    decode: Vec<(TextBase, String, String)>,
    invalid_encodings: Vec<(TextBase, String)>,
    number_base: Vec<(String, String, String, String)>,
    invalid_numbers: Vec<(String, String, String)>,
    replace_many: Vec<(String, Replacements, String)>,
    hash: Vec<(HashAlgorithm, String, String)>,
    sign: Vec<(HmacAlgorithm, SignatureEncoding, String, String, String)>,
    slug: Vec<(String, String)>,
    remove_accents: Vec<(String, String)>,
    case: Vec<(String, String, String, String)>,
    between: Vec<(String, String, String, String)>,
    url_part: Vec<(UrlPart, String, String)>,
    url_parameter: Vec<(String, String, String)>,
}

fn cases() -> Cases {
    serde_json::from_str(include_str!("../../fixtures/text_conversions.json")).expect("the cases")
}

fn base(value: &str) -> i64 {
    value.parse().expect("a base")
}

#[test]
fn turns_html_into_markdown_and_text() {
    for case in cases().html {
        assert_eq!(html_to_markdown(&case.html), case.markdown, "{}", case.name);
        assert_eq!(strip_html(&case.html), case.text, "{}", case.name);
    }
}

#[test]
fn turns_markdown_into_html() {
    for case in cases().markdown {
        assert_eq!(markdown_to_html(&case.markdown), case.html, "{}", case.name);
    }
}

#[test]
fn reads_and_writes_entities() {
    let cases = cases();
    for (html, text) in cases.decode_html {
        assert_eq!(decode_html(&html), text);
    }
    for (text, html) in cases.escape_html {
        assert_eq!(escape_html(&text), html);
        assert_eq!(decode_html(&html), text);
    }
    assert!(ENTITIES.is_sorted_by_key(|&(name, _)| name));
    assert_eq!(ENTITIES.len(), cases.entities.len());
    for (name, text) in cases.entities {
        assert_eq!(decode_html(&format!("&{name};")), text, "{name}");
    }
}

#[test]
fn writes_and_reads_text_in_every_base() {
    let cases = cases();
    for (base, text, encoded) in cases.encode {
        assert_eq!(encode_text(base, &text), encoded, "{base:?}");
        assert_eq!(decode_text(base, &encoded), Ok(text), "{base:?}");
    }
    for (base, encoded, text) in cases.decode {
        assert_eq!(decode_text(base, &encoded), Ok(text), "{base:?}");
    }
    for (base, encoded) in cases.invalid_encodings {
        assert!(decode_text(base, &encoded).is_err(), "{base:?} {encoded}");
    }
}

#[test]
fn moves_numbers_between_bases() {
    let cases = cases();
    for (value, from, to, expected) in cases.number_base {
        assert_eq!(convert_base(&value, base(&from), base(&to)), Ok(expected));
    }
    for (value, from, to) in cases.invalid_numbers {
        assert!(
            convert_base(&value, base(&from), base(&to)).is_err(),
            "{value}"
        );
    }
}

#[test]
fn replaces_everything_in_one_pass() {
    for (text, replacements, expected) in cases().replace_many {
        assert_eq!(replace_many(&text, &replacements, 4096), expected);
    }
    let doubled = [("a".to_owned(), "aa".to_owned())];
    assert!(replace_many(&"a".repeat(10_000), &doubled, 100).len() <= 101);
}

#[test]
fn hashes_and_signs_text() {
    let cases = cases();
    for (algorithm, text, expected) in cases.hash {
        assert_eq!(hash_text(algorithm, &text), expected, "{algorithm:?}");
    }
    for (algorithm, encoding, text, key, expected) in cases.sign {
        assert_eq!(
            sign_text(algorithm, encoding, &text, &key),
            Ok(expected),
            "{algorithm:?} {encoding:?}"
        );
    }
    for key in ["", "{secret:api_key}", "a{secret:api_key}"] {
        assert!(
            sign_text(HmacAlgorithm::Sha256, SignatureEncoding::Hex, "a", key).is_err(),
            "{key}"
        );
    }
}

#[test]
fn writes_names() {
    let cases = cases();
    for (text, expected) in cases.slug {
        assert_eq!(slug(&text), expected);
    }
    for (text, expected) in cases.remove_accents {
        assert_eq!(remove_accents(&text), expected);
    }
    for (text, camel, snake, kebab) in cases.case {
        assert_eq!(camel_case(&text), camel);
        assert_eq!(snake_case(&text), snake);
        assert_eq!(kebab_case(&text), kebab);
    }
}

#[test]
fn reads_parts_of_texts_and_addresses() {
    let cases = cases();
    for (text, start, end, expected) in cases.between {
        assert_eq!(between(&text, &start, &end), expected, "{text}");
    }
    for (part, address, expected) in cases.url_part {
        assert_eq!(url_part(part, &address), expected, "{part:?} {address}");
    }
    for (address, name, expected) in cases.url_parameter {
        assert_eq!(url_parameter(&address, &name), expected, "{name}");
    }
}

/// A page comes from anywhere: none may keep a run busy.
#[test]
fn stays_quick_on_hostile_text() {
    let started = std::time::Instant::now();
    for piece in [
        "<",
        "<a",
        "<a \"",
        "<a '\">",
        "<b>",
        "<ul><li>a",
        "<blockquote>a<br>",
        "<script>",
        "<!--",
        "&",
        "&#",
        "<a href=https://x.org>a",
        "<pre>",
        "</",
        "<i>a<b>a",
    ] {
        let page = piece.repeat(200_000 / piece.len());
        html_to_markdown(&page);
        strip_html(&page);
    }
    for piece in [
        "*a ",
        "**a",
        "[",
        "[a](",
        "`a``",
        "||",
        "_a*",
        "> ",
        "- a\n ",
        "```\n",
        "http://a ",
        "***",
    ] {
        markdown_to_html(&piece.repeat(4096 / piece.len()));
    }
    for base in [TextBase::Base2, TextBase::Base58] {
        let encoded = encode_text(base, &"é".repeat(5_000));
        assert_eq!(decode_text(base, &encoded), Ok("é".repeat(4_096)));
    }
    assert!(started.elapsed().as_secs() < 20, "{:?}", started.elapsed());
}
