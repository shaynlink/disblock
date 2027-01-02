//! Names made from texts: without accents, as slugs, or in the case of a key.

use unicode_normalization::UnicodeNormalization as _;
use unicode_normalization::char::is_combining_mark;

/// Letters that Unicode does not split into a plain letter and an accent.
const PLAIN_LETTERS: [(char, &str); 23] = [
    ('ß', "ss"),
    ('ẞ', "SS"),
    ('æ', "ae"),
    ('Æ', "AE"),
    ('œ', "oe"),
    ('Œ', "OE"),
    ('ø', "o"),
    ('Ø', "O"),
    ('đ', "d"),
    ('Đ', "D"),
    ('ð', "d"),
    ('Ð', "D"),
    ('þ', "th"),
    ('Þ', "TH"),
    ('ł', "l"),
    ('Ł', "L"),
    ('ħ', "h"),
    ('Ħ', "H"),
    ('ŧ', "t"),
    ('Ŧ', "T"),
    ('ı', "i"),
    // Russian readers write one for the other.
    ('ё', "е"),
    ('Ё', "Е"),
];

/// Removes the accents of Latin and Greek letters. Marks that make another letter in their script,
/// as in `й` or `が`, stay.
pub(super) fn remove_accents(value: &str) -> String {
    let mut cyrillic = false;
    value
        .nfd()
        .filter(|&ch| {
            let accent = matches!(ch, '\u{300}'..='\u{36f}');
            if !accent {
                cyrillic = matches!(ch, '\u{400}'..='\u{52f}');
            }
            !accent || cyrillic
        })
        .nfc()
        .fold(String::with_capacity(value.len()), |mut out, ch| {
            match PLAIN_LETTERS.iter().find(|(letter, _)| *letter == ch) {
                Some((_, plain)) => out.push_str(plain),
                None => out.push(ch),
            }
            out
        })
}

fn in_word(ch: char) -> bool {
    ch.is_alphanumeric() || is_combining_mark(ch)
}

/// A text as the end of a web address: `Été 2027 !` becomes `ete-2027`.
pub(super) fn slug(value: &str) -> String {
    remove_accents(value)
        .to_lowercase()
        .split(|ch| !in_word(ch))
        .filter(|word| !word.is_empty())
        .collect::<Vec<_>>()
        .join("-")
}

/// The words of a text or of a name, in lowercase and without accents. `HTTPServer` is two words.
fn words(value: &str) -> Vec<String> {
    let plain: Vec<char> = remove_accents(value).chars().collect();
    let mut words = Vec::new();
    let mut word = String::new();
    for (index, &ch) in plain.iter().enumerate() {
        let before = index.checked_sub(1).map(|index| plain[index]);
        let after = plain.get(index + 1);
        let starts = ch.is_uppercase()
            && before.is_some_and(|before| {
                !before.is_uppercase() || after.is_some_and(|after| after.is_lowercase())
            });
        if (starts || !in_word(ch)) && !word.is_empty() {
            words.push(std::mem::take(&mut word).to_lowercase());
        }
        if in_word(ch) {
            word.push(ch);
        }
    }
    if !word.is_empty() {
        words.push(word.to_lowercase());
    }
    words
}

pub(super) fn camel_case(value: &str) -> String {
    words(value)
        .iter()
        .enumerate()
        .map(|(index, word)| match index {
            0 => word.clone(),
            _ => super::text::capitalize(word),
        })
        .collect()
}

pub(super) fn snake_case(value: &str) -> String {
    words(value).join("_")
}

pub(super) fn kebab_case(value: &str) -> String {
    words(value).join("-")
}
