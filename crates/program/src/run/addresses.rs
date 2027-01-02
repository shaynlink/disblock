//! The parts of a web address. What is no web address has none: they are all empty.

use percent_encoding::percent_decode_str;
use url::Url;

use crate::model::UrlPart;

fn web_address(value: &str) -> Option<Url> {
    Url::parse(value)
        .ok()
        .filter(|url| matches!(url.scheme(), "http" | "https"))
}

pub(super) fn url_part(part: UrlPart, value: &str) -> String {
    let Some(url) = web_address(value) else {
        return String::new();
    };
    match part {
        UrlPart::Domain => url.host_str().unwrap_or_default().to_owned(),
        UrlPart::Path => url.path().to_owned(),
        UrlPart::LastSegment => {
            let segment = url.path().split('/').rfind(|segment| !segment.is_empty());
            percent_decode_str(segment.unwrap_or_default())
                .decode_utf8_lossy()
                .into_owned()
        }
    }
}

/// The first value of a parameter, decoded.
pub(super) fn url_parameter(value: &str, name: &str) -> String {
    web_address(value)
        .and_then(|url| {
            url.query_pairs()
                .find(|(key, _)| key == name)
                .map(|(_, value)| value.into_owned())
        })
        .unwrap_or_default()
}
