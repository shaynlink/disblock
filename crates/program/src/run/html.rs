//! HTML and Discord Markdown, one written as the other.
//!
//! The editor's simulator does the same in `web/src/blocks/html.ts`: both are tested with
//! `fixtures/text_conversions.json`.

use super::entities::named_entity;
use super::text::truncate_chars;

/// What a conversion from Markdown reads, which is what an embed holds.
const MAX_MARKDOWN_LEN: usize = 4096;
/// Emphasis inside emphasis, past which the marks are left as they are.
const MAX_INLINE_DEPTH: usize = 8;
/// Lists inside lists, past which the lines are no longer indented.
const MAX_INDENT: usize = 10;

pub(super) fn escape_html(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for ch in value.chars() {
        push_escaped(&mut out, ch);
    }
    out
}

fn push_escaped(out: &mut String, ch: char) {
    match ch {
        '&' => out.push_str("&amp;"),
        '<' => out.push_str("&lt;"),
        '>' => out.push_str("&gt;"),
        '"' => out.push_str("&quot;"),
        '\'' => out.push_str("&#39;"),
        _ => out.push(ch),
    }
}

/// Reads every entity once: `&amp;lt;` is the text `&lt;`.
pub(super) fn decode_html(value: &str) -> String {
    /// The longest entity, `&thetasym;`, and some room for the zeros of a number.
    const MAX_NAME_LEN: usize = 12;
    let mut out = String::with_capacity(value.len());
    let mut rest = value;
    while let Some(start) = rest.find('&') {
        out.push_str(&rest[..start]);
        rest = &rest[start..];
        let name = rest
            .bytes()
            .skip(1)
            .take(MAX_NAME_LEN)
            .position(|byte| byte == b';')
            .map(|length| &rest[1..=length]);
        if let Some((name, ch)) = name.and_then(|name| Some((name, entity(name)?))) {
            out.push(ch);
            rest = &rest[name.len() + 2..];
        } else {
            out.push('&');
            rest = &rest[1..];
        }
    }
    out.push_str(rest);
    out
}

fn entity(name: &str) -> Option<char> {
    let Some(number) = name.strip_prefix('#') else {
        return named_entity(name);
    };
    let (digits, radix) = match number.strip_prefix(['x', 'X']) {
        Some(digits) => (digits, 16),
        None => (number, 10),
    };
    if digits.is_empty() || !digits.chars().all(|digit| digit.is_digit(radix)) {
        return None;
    }
    let code = u32::from_str_radix(digits, radix).unwrap_or(0);
    Some(match code {
        0 => char::REPLACEMENT_CHARACTER,
        0x80..=0x9f => windows_character(code),
        _ => char::from_u32(code).unwrap_or(char::REPLACEMENT_CHARACTER),
    })
}

/// Pages number these characters as Windows does, and browsers follow.
fn windows_character(code: u32) -> char {
    const CHARACTERS: [char; 32] = [
        '€', '\u{81}', '‚', 'ƒ', '„', '…', '†', '‡', 'ˆ', '‰', 'Š', '‹', 'Œ', '\u{8d}', 'Ž',
        '\u{8f}', '\u{90}', '‘', '’', '“', '”', '•', '–', '—', '˜', '™', 'š', '›', 'œ', '\u{9d}',
        'ž', 'Ÿ',
    ];
    usize::try_from(code)
        .ok()
        .and_then(|code| CHARACTERS.get(code.checked_sub(0x80)?))
        .copied()
        .unwrap_or(char::REPLACEMENT_CHARACTER)
}

/// The text of a page, a line for each of its paragraphs, list items and rows.
pub(super) fn strip_html(value: &str) -> String {
    Writer::new(false).read(value)
}

pub(super) fn html_to_markdown(value: &str) -> String {
    Writer::new(true).read(value)
}

enum Token<'a> {
    Text(&'a str),
    Open { name: String, attributes: &'a str },
    Close(String),
}

/// Cuts a page into its tags and the text between them. A `<` that starts no tag is text.
struct Tokens<'a> {
    rest: &'a str,
    /// No `>` is left, so no tag either: looking for it again at each `<` would take too long.
    only_text: bool,
}

impl<'a> Tokens<'a> {
    /// The markup `rest` starts with, and its length. `None` when it is text.
    fn markup(&mut self) -> Option<(Option<Token<'a>>, usize)> {
        let rest = self.rest;
        if self.only_text || !rest.starts_with('<') {
            return None;
        }
        if let Some(comment) = rest.strip_prefix("<!--") {
            let length = comment.find("-->").map_or(rest.len(), |end| end + 7);
            return Some((None, length));
        }
        let bytes = rest.as_bytes();
        let (closing, name_start) = match bytes.get(1)? {
            b'/' => (true, 2),
            _ => (false, 1),
        };
        let first = *bytes.get(name_start)?;
        let declaration = !closing && matches!(first, b'!' | b'?');
        if !declaration && !first.is_ascii_alphabetic() {
            return None;
        }
        let Some(end) = tag_end(rest) else {
            self.only_text = true;
            return None;
        };
        if declaration {
            return Some((None, end + 1));
        }
        let inside = &rest[name_start..end];
        let name_length = inside
            .find(|ch: char| !(ch.is_ascii_alphanumeric() || matches!(ch, '-' | ':')))
            .unwrap_or(inside.len());
        let name = inside[..name_length].to_ascii_lowercase();
        if closing {
            return Some((Some(Token::Close(name)), end + 1));
        }
        if matches!(name.as_str(), "script" | "style" | "head" | "template") {
            let after = &rest[end + 1..];
            return Some((None, end + 1 + hidden_length(after, &name)));
        }
        let attributes = &inside[name_length..];
        Some((Some(Token::Open { name, attributes }), end + 1))
    }
}

impl<'a> Iterator for Tokens<'a> {
    type Item = Token<'a>;

    fn next(&mut self) -> Option<Self::Item> {
        while !self.rest.is_empty() {
            if let Some((token, length)) = self.markup() {
                self.rest = &self.rest[length..];
                if token.is_some() {
                    return token;
                }
                continue;
            }
            let length = self
                .rest
                .char_indices()
                .skip(1)
                .find(|&(_, ch)| ch == '<')
                .map_or(self.rest.len(), |(index, _)| index);
            let (text, rest) = self.rest.split_at(length);
            self.rest = rest;
            return Some(Token::Text(text));
        }
        None
    }
}

/// Where the `>` of a tag is: the first one outside of quotes, or the first one if a quote never
/// ends.
fn tag_end(tag: &str) -> Option<usize> {
    let mut quote = None;
    for (index, byte) in tag.bytes().enumerate() {
        match (quote, byte) {
            (None, b'>') => return Some(index),
            (None, b'"' | b'\'') => quote = Some(byte),
            (Some(open), _) if open == byte => quote = None,
            _ => {}
        }
    }
    tag.find('>')
}

/// The length of what a page never shows, its closing tag included.
fn hidden_length(after: &str, name: &str) -> usize {
    let mut from = 0;
    while let Some(start) = after[from..].find("</").map(|index| from + index + 2) {
        let bytes = &after.as_bytes()[start..];
        let closes = bytes
            .get(..name.len())
            .is_some_and(|found| found.eq_ignore_ascii_case(name.as_bytes()))
            && !bytes
                .get(name.len())
                .is_some_and(|byte| byte.is_ascii_alphanumeric());
        if closes {
            return after[start..]
                .find('>')
                .map_or(after.len(), |end| start + end + 1);
        }
        from = start;
    }
    after.len()
}

fn attribute(attributes: &str, wanted: &str) -> Option<String> {
    let mut rest = attributes;
    loop {
        rest = rest.trim_start_matches(|ch: char| ch.is_ascii_whitespace() || ch == '/');
        if rest.is_empty() {
            return None;
        }
        let name_length = rest
            .char_indices()
            .skip(1)
            .find(|(_, ch)| ch.is_ascii_whitespace() || matches!(ch, '=' | '/'))
            .map_or(rest.len(), |(index, _)| index);
        let (name, after) = rest.split_at(name_length);
        rest = after.trim_ascii_start();
        let mut value = "";
        if let Some(after) = rest.strip_prefix('=') {
            let after = after.trim_ascii_start();
            let quote = after.chars().next().filter(|ch| matches!(ch, '"' | '\''));
            (value, rest) = match quote {
                Some(quote) => after[1..].split_once(quote).unwrap_or((&after[1..], "")),
                None => after.split_at(
                    after
                        .find(|ch: char| ch.is_ascii_whitespace())
                        .unwrap_or(after.len()),
                ),
            };
        }
        if name.eq_ignore_ascii_case(wanted) {
            return Some(decode_html(value));
        }
    }
}

/// An address Discord makes a link of, without what would end it too soon.
fn web_address(value: &str) -> Option<String> {
    let value = value.trim();
    (value.starts_with("https://") || value.starts_with("http://")).then(|| {
        value
            .replace(' ', "%20")
            .replace('(', "%28")
            .replace(')', "%29")
    })
}

/// The marks around a piece of text. They are written with its first word, and not at all when
/// it has none.
struct Mark {
    sign: &'static str,
    /// Where a link leads.
    address: Option<String>,
    /// Where the mark was written.
    start: Option<usize>,
    /// The same mark opened again inside of itself.
    repeated: usize,
}

const LINK: &str = "[";

enum Code {
    Inline,
    Block { language: String },
}

/// Writes a page as text, with Discord's Markdown or without.
struct Writer {
    out: String,
    markdown: bool,
    /// The line breaks due before the next word.
    breaks: usize,
    /// Whether a space is due before the next word.
    space: bool,
    /// Whether the last line was a title: what follows comes right below it.
    after_title: bool,
    /// What the next line starts with, such as the bullet of a list.
    prefix: String,
    /// The lists being written, with the last number of those that count.
    lists: Vec<Option<u32>>,
    quotes: usize,
    quote_starts: bool,
    row_has_cell: bool,
    marks: Vec<Mark>,
    /// The last mark closed, and where: opened again right there, it goes on.
    closed: Option<(usize, &'static str)>,
    code: Option<(Code, String)>,
}

impl Writer {
    fn new(markdown: bool) -> Self {
        Self {
            out: String::new(),
            markdown,
            breaks: 0,
            space: false,
            after_title: false,
            prefix: String::new(),
            lists: Vec::new(),
            quotes: 0,
            quote_starts: false,
            row_has_cell: false,
            marks: Vec::new(),
            closed: None,
            code: None,
        }
    }

    fn read(mut self, html: &str) -> String {
        let tokens = Tokens {
            rest: html,
            only_text: false,
        };
        for token in tokens {
            match token {
                Token::Text(text) => self.text(text),
                Token::Open { name, attributes } => self.open(&name, attributes),
                Token::Close(name) => self.close(&name),
            }
        }
        self.end_code();
        self.close_marks(0);
        let end = self.out.trim_end().len();
        self.out.truncate(end);
        self.out
    }

    fn text(&mut self, raw: &str) {
        let text = decode_html(raw);
        if let Some((_, code)) = &mut self.code {
            code.push_str(&text);
            return;
        }
        if text.starts_with(|ch: char| ch.is_ascii_whitespace()) {
            self.space = true;
        }
        for (index, word) in text.split_ascii_whitespace().enumerate() {
            if index > 0 {
                self.space = true;
            }
            self.word(word);
        }
        if text.ends_with(|ch: char| ch.is_ascii_whitespace()) {
            self.space = true;
        }
    }

    fn word(&mut self, word: &str) {
        let starts_line = self.start_word();
        if self.markdown {
            let word = escape_word(word, starts_line && self.marks.is_empty());
            self.out.push_str(&word);
        } else {
            self.out.push_str(word);
        }
    }

    /// Writes what comes before a word, and says whether the word starts a line.
    fn start_word(&mut self) -> bool {
        let starts_line = self.start_line();
        if self.space {
            self.out.push(' ');
            self.space = false;
        }
        self.open_marks();
        starts_line
    }

    fn start_line(&mut self) -> bool {
        let first = self.out.is_empty();
        if !first && self.breaks == 0 {
            return false;
        }
        let quoted = self.markdown && self.quotes > 0;
        if !first {
            for _ in 0..self.breaks {
                self.out.push('\n');
                if quoted && !self.quote_starts {
                    self.out.push_str("> ");
                }
            }
        }
        if quoted && self.quote_starts {
            self.out.push_str("> ");
        }
        if !self.prefix.is_empty() {
            self.out.push_str(&std::mem::take(&mut self.prefix));
        } else if self.markdown && !first {
            self.out
                .push_str(&"  ".repeat(self.lists.len().min(MAX_INDENT)));
        }
        self.quote_starts = false;
        self.after_title = false;
        self.breaks = 0;
        self.space = false;
        true
    }

    /// Ends the line, and leaves an empty one when `breaks` is 2. Lists and titles stay tight.
    fn block(&mut self, breaks: usize) {
        let tight = self.after_title || !self.lists.is_empty();
        self.breaks = self.breaks.max(if tight { 1 } else { breaks });
    }

    fn open(&mut self, name: &str, attributes: &str) {
        if let Some((code, text)) = &mut self.code {
            match (name, code) {
                ("br", _) => text.push('\n'),
                ("code", Code::Block { language }) if language.is_empty() => {
                    *language = language_of(attributes);
                }
                _ => {}
            }
            return;
        }
        match name {
            "br" => self.breaks = (self.breaks + 1).min(2),
            "p" | "hr" => self.block(2),
            "h1" | "h2" | "h3" | "h4" | "h5" | "h6" => self.open_title(name),
            "ul" | "ol" => {
                if self.lists.is_empty() {
                    self.breaks = 1;
                }
                self.lists.push((name == "ol").then_some(0));
            }
            "li" => self.open_item(),
            "blockquote" => {
                self.block(1);
                self.quotes += 1;
                self.quote_starts |= self.quotes == 1;
            }
            "tr" => {
                self.block(1);
                self.row_has_cell = false;
            }
            "td" | "th" => {
                if self.row_has_cell {
                    self.space = true;
                    self.start_word();
                    self.out.push('|');
                    self.space = true;
                }
                self.row_has_cell = true;
            }
            "pre" => {
                let language = language_of(attributes);
                self.code = Some((Code::Block { language }, String::new()));
            }
            "code" | "kbd" | "samp" | "tt" if self.markdown => {
                self.code = Some((Code::Inline, String::new()));
            }
            "a" => {
                if let Some(address) =
                    attribute(attributes, "href").and_then(|href| web_address(&href))
                {
                    self.open_mark(LINK, Some(address));
                }
            }
            "img" => self.image(attributes),
            _ if is_block(name) => self.block(1),
            _ => {
                if let Some(sign) = mark_sign(name) {
                    self.open_mark(sign, None);
                }
            }
        }
    }

    fn close(&mut self, name: &str) {
        if let Some((code, _)) = &self.code {
            let ends = match code {
                Code::Inline => matches!(name, "code" | "kbd" | "samp" | "tt"),
                Code::Block { .. } => name == "pre",
            };
            if ends {
                self.end_code();
            }
            return;
        }
        match name {
            "p" => self.block(2),
            "h1" | "h2" | "h3" | "h4" | "h5" | "h6" => {
                if matches!(name, "h4" | "h5" | "h6") {
                    self.close_mark("**");
                }
                self.prefix.clear();
                self.block(1);
                self.after_title = true;
            }
            "ul" | "ol" => {
                if self.lists.pop().is_some() {
                    self.block(2);
                }
            }
            "li" => {
                self.prefix.clear();
                self.block(1);
            }
            "blockquote" => {
                self.quotes = self.quotes.saturating_sub(1);
                self.quote_starts &= self.quotes > 0;
                self.block(1);
            }
            "a" => self.close_mark(LINK),
            _ if is_block(name) => self.block(1),
            _ => {
                if let Some(sign) = mark_sign(name) {
                    self.close_mark(sign);
                }
            }
        }
    }

    /// Discord has three sizes of titles; the smaller ones are bold lines.
    fn open_title(&mut self, name: &str) {
        self.block(2);
        let sign = match name {
            "h1" => "# ",
            "h2" => "## ",
            "h3" => "### ",
            _ => return self.open_mark("**", None),
        };
        if self.markdown {
            self.prefix.push_str(sign);
        }
    }

    fn open_item(&mut self) {
        self.block(1);
        if !self.markdown {
            return;
        }
        let indent = "  ".repeat(self.lists.len().clamp(1, MAX_INDENT) - 1);
        self.prefix = match self.lists.last_mut() {
            Some(Some(number)) => {
                *number += 1;
                format!("{indent}{number}. ")
            }
            _ => format!("{indent}- "),
        };
    }

    fn image(&mut self, attributes: &str) {
        let text = attribute(attributes, "alt").unwrap_or_default();
        let linked = self.marks.iter().any(|mark| mark.address.is_some());
        let address = attribute(attributes, "src")
            .filter(|_| self.markdown && !linked)
            .and_then(|src| web_address(&src));
        match address {
            Some(address) if text.trim().is_empty() => self.word(&address),
            Some(address) => {
                self.open_mark(LINK, Some(address));
                self.text(&escape_html(&text));
                self.close_mark(LINK);
            }
            None => self.text(&escape_html(&text)),
        }
    }

    fn end_code(&mut self) {
        match self.code.take() {
            Some((Code::Inline, text)) => {
                let text = text.split_ascii_whitespace().collect::<Vec<_>>().join(" ");
                if text.is_empty() {
                    return;
                }
                self.start_word();
                if text.contains('`') {
                    self.out.push_str("`` ");
                    self.out.push_str(&text);
                    self.out.push_str(" ``");
                } else {
                    self.out.push('`');
                    self.out.push_str(&text);
                    self.out.push('`');
                }
            }
            Some((Code::Block { language }, text)) => {
                let text = text.trim_matches('\n').replace('\r', "");
                if text.trim().is_empty() {
                    return;
                }
                self.block(1);
                self.start_line();
                if self.markdown {
                    let text = text.replace("```", "``\u{200b}`");
                    let block = format!("```{language}\n{text}\n```");
                    if self.quotes > 0 {
                        self.out.push_str(&block.replace('\n', "\n> "));
                    } else {
                        self.out.push_str(&block);
                    }
                } else {
                    self.out.push_str(&text);
                }
                self.block(1);
            }
            None => {}
        }
    }

    fn open_mark(&mut self, sign: &'static str, address: Option<String>) {
        if !self.markdown {
            return;
        }
        if let Some(mark) = self.marks.iter_mut().find(|mark| mark.sign == sign) {
            mark.repeated += 1;
        } else {
            self.marks.push(Mark {
                sign,
                address,
                start: None,
                repeated: 0,
            });
        }
    }

    fn open_marks(&mut self) {
        for mark in &mut self.marks {
            if mark.start.is_some() {
                continue;
            }
            if mark.address.is_none() && self.closed == Some((self.out.len(), mark.sign)) {
                self.out.truncate(self.out.len() - mark.sign.len());
            } else {
                self.out.push_str(mark.sign);
            }
            self.closed = None;
            mark.start = Some(self.out.len());
        }
    }

    fn close_mark(&mut self, sign: &str) {
        let Some(index) = self.marks.iter().rposition(|mark| mark.sign == sign) else {
            return;
        };
        if self.marks[index].repeated > 0 {
            self.marks[index].repeated -= 1;
        } else {
            self.close_marks(index);
        }
    }

    /// Closes a mark and those opened inside of it.
    fn close_marks(&mut self, index: usize) {
        for mark in self.marks.split_off(index).into_iter().rev() {
            let Some(start) = mark.start else {
                continue;
            };
            match mark.address {
                // Discord shows an address as it is, and not one that leads to another.
                Some(address) if self.out[start..] == address => {
                    self.out.truncate(start - LINK.len());
                    self.out.push_str(&address);
                }
                Some(address) => {
                    self.out.push_str("](");
                    self.out.push_str(&address);
                    self.out.push(')');
                }
                None => {
                    self.out.push_str(mark.sign);
                    self.closed = Some((self.out.len(), mark.sign));
                }
            }
        }
    }
}

fn mark_sign(name: &str) -> Option<&'static str> {
    Some(match name {
        "b" | "strong" => "**",
        "i" | "em" => "*",
        "u" | "ins" => "__",
        "s" | "strike" | "del" => "~~",
        _ => return None,
    })
}

fn is_block(name: &str) -> bool {
    matches!(
        name,
        "address"
            | "article"
            | "aside"
            | "body"
            | "caption"
            | "center"
            | "dd"
            | "details"
            | "div"
            | "dl"
            | "dt"
            | "fieldset"
            | "figcaption"
            | "figure"
            | "footer"
            | "form"
            | "header"
            | "html"
            | "main"
            | "nav"
            | "section"
            | "summary"
            | "table"
            | "tbody"
            | "tfoot"
            | "thead"
            | "tr"
    )
}

/// The language in a class such as `language-rust`.
fn language_of(attributes: &str) -> String {
    attribute(attributes, "class")
        .unwrap_or_default()
        .split_ascii_whitespace()
        .find_map(|class| {
            class
                .strip_prefix("language-")
                .or_else(|| class.strip_prefix("lang-"))
        })
        .filter(|language| is_language(language))
        .unwrap_or_default()
        .to_owned()
}

fn is_language(value: &str) -> bool {
    value
        .bytes()
        .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'+' | b'#' | b'_'))
}

/// Keeps a word of a page from being read as Markdown. Addresses, mentions and emojis stay.
fn escape_word(word: &str, starts_line: bool) -> String {
    if word.contains("://")
        || ["<@", "<#", "<:", "<a:", "<t:", "</"]
            .iter()
            .any(|start| word.starts_with(start))
    {
        return word.to_owned();
    }
    if starts_line && matches!(word, "#" | "##" | "###" | "-" | "-#" | ">" | ">>>") {
        return format!("\\{word}");
    }
    let chars: Vec<char> = word.chars().collect();
    let mut out = String::with_capacity(word.len());
    for (index, &ch) in chars.iter().enumerate() {
        let before = index.checked_sub(1).map(|index| chars[index]);
        let after = chars.get(index + 1).copied();
        let escaped = match ch {
            '\\' | '*' | '`' => true,
            '_' => !(is_word(before) && is_word(after)),
            '~' | '|' => before == Some(ch) || after == Some(ch),
            _ => false,
        };
        if escaped {
            out.push('\\');
        }
        out.push(ch);
    }
    out
}

fn is_word(ch: Option<char>) -> bool {
    ch.is_some_and(char::is_alphanumeric)
}

pub(super) fn markdown_to_html(value: &str) -> String {
    let text = truncate_chars(value, MAX_MARKDOWN_LEN).replace('\r', "");
    blocks_to_html(&text.split('\n').collect::<Vec<_>>(), false)
}

struct Item<'a> {
    indent: usize,
    /// The number of a list that counts.
    number: Option<u32>,
    text: Vec<&'a str>,
}

fn blocks_to_html(lines: &[&str], quoted: bool) -> String {
    let mut out = String::new();
    let mut index = 0;
    while let Some(&line) = lines.get(index) {
        if line.trim().is_empty() {
            index += 1;
        } else if let Some(first) = line.trim_start().strip_prefix("```") {
            index += 1;
            index += code_to_html(first, &lines[index..], &mut out);
        } else if let Some((tag, text)) = title(line) {
            out.push_str(&format!("<{tag}>{}</{tag}>", inline_to_html(text, 0)));
            index += 1;
        } else if let Some(text) = line.strip_prefix("-# ") {
            out.push_str(&format!(
                "<p><small>{}</small></p>",
                inline_to_html(text, 0)
            ));
            index += 1;
        } else if let Some(first) = line.strip_prefix(">>> ").filter(|_| !quoted) {
            let mut inside = vec![first];
            inside.extend(&lines[index + 1..]);
            out.push_str(&format!(
                "<blockquote>{}</blockquote>",
                blocks_to_html(&inside, true)
            ));
            index = lines.len();
        } else if !quoted && quote(line).is_some() {
            let inside: Vec<&str> = lines[index..]
                .iter()
                .map_while(|line| quote(line))
                .collect();
            index += inside.len();
            out.push_str(&format!(
                "<blockquote>{}</blockquote>",
                blocks_to_html(&inside, true)
            ));
        } else if item(line).is_some() {
            let mut items: Vec<Item<'_>> = Vec::new();
            while let Some(&line) = lines.get(index) {
                if let Some(item) = item(line) {
                    items.push(item);
                } else if let Some(last) = items
                    .last_mut()
                    .filter(|_| line.starts_with("  ") && !line.trim().is_empty())
                {
                    last.text.push(line.trim_start());
                } else {
                    break;
                }
                index += 1;
            }
            let mut position = 0;
            while position < items.len() {
                list_to_html(&items, &mut position, &mut out);
            }
        } else {
            let mut paragraph = vec![line];
            index += 1;
            while let Some(&line) = lines.get(index) {
                if line.trim().is_empty() || starts_block(line, quoted) {
                    break;
                }
                paragraph.push(line);
                index += 1;
            }
            out.push_str(&format!(
                "<p>{}</p>",
                inline_to_html(&paragraph.join("\n"), 0)
            ));
        }
    }
    out
}

fn starts_block(line: &str, quoted: bool) -> bool {
    line.trim_start().starts_with("```")
        || title(line).is_some()
        || line.starts_with("-# ")
        || (!quoted && (line.starts_with(">>> ") || quote(line).is_some()))
        || item(line).is_some()
}

fn title(line: &str) -> Option<(&'static str, &str)> {
    [("# ", "h1"), ("## ", "h2"), ("### ", "h3")]
        .into_iter()
        .find_map(|(sign, tag)| Some((tag, line.strip_prefix(sign)?.trim())))
        .filter(|(_, text)| !text.is_empty())
}

fn quote(line: &str) -> Option<&str> {
    line.strip_prefix("> ")
        .or_else(|| (line == ">").then_some(""))
}

fn item(line: &str) -> Option<Item<'_>> {
    let text = line.trim_start_matches(' ');
    let indent = line.len() - text.len();
    let (number, text) = if let Some(text) =
        text.strip_prefix("- ").or_else(|| text.strip_prefix("* "))
    {
        (None, text)
    } else {
        let (digits, text) = text.split_once(". ")?;
        if digits.is_empty() || digits.len() > 9 || !digits.bytes().all(|b| b.is_ascii_digit()) {
            return None;
        }
        (Some(digits.parse().ok()?), text)
    };
    Some(Item {
        indent,
        number,
        text: vec![text.trim()],
    })
}

/// Writes the list that starts at `position`, and the ones inside of it.
fn list_to_html(items: &[Item<'_>], position: &mut usize, out: &mut String) {
    let Item { indent, number, .. } = items[*position];
    let tag = if number.is_some() { "ol" } else { "ul" };
    match number {
        Some(number) if number != 1 => out.push_str(&format!("<ol start=\"{number}\">")),
        _ => out.push_str(&format!("<{tag}>")),
    }
    while let Some(item) = items.get(*position) {
        if item.indent != indent || item.number.is_some() != number.is_some() {
            break;
        }
        out.push_str("<li>");
        out.push_str(&inline_to_html(&item.text.join("\n"), 0));
        *position += 1;
        while items
            .get(*position)
            .is_some_and(|inner| inner.indent > indent)
        {
            list_to_html(items, position, out);
        }
        out.push_str("</li>");
    }
    out.push_str(&format!("</{tag}>"));
}

/// Writes a code block, and returns how many of the lines after its first one it holds.
fn code_to_html(first: &str, lines: &[&str], out: &mut String) -> usize {
    const FENCE: &str = "```";
    let mut code: Vec<&str> = Vec::new();
    let mut language = "";
    let mut read = 0;
    if let Some(only) = first.trim_end().strip_suffix(FENCE) {
        code.push(only);
    } else {
        if is_language(first.trim()) {
            language = first.trim();
        } else {
            code.push(first);
        }
        for line in lines {
            read += 1;
            if let Some(last) = line.trim_end().strip_suffix(FENCE) {
                if !last.is_empty() {
                    code.push(last);
                }
                break;
            }
            code.push(line);
        }
    }
    let class = if language.is_empty() {
        String::new()
    } else {
        format!(" class=\"language-{language}\"")
    };
    out.push_str(&format!(
        "<pre><code{class}>{}</code></pre>",
        escape_html(&code.join("\n"))
    ));
    read
}

/// The marks of Discord, the longest first, and the tag of each.
const INLINE_MARKS: [(&str, &str); 6] = [
    ("**", "strong"),
    ("__", "u"),
    ("~~", "s"),
    ("||", "span"),
    ("*", "em"),
    ("_", "em"),
];

fn inline_to_html(text: &str, depth: usize) -> String {
    let chars: Vec<char> = text.chars().collect();
    let mut out = String::with_capacity(text.len());
    let mut index = 0;
    while let Some(&ch) = chars.get(index) {
        let next = chars.get(index + 1).copied();
        if ch == '\\' && next.is_some_and(|next| next.is_ascii_punctuation()) {
            push_escaped(&mut out, next.unwrap_or_default());
            index += 2;
        } else if ch == '`' {
            index += code_span_to_html(&chars[index..], &mut out);
        } else if let Some((html, length)) = link_to_html(&chars[index..], depth) {
            out.push_str(&html);
            index += length;
        } else if let Some((html, length)) = mark_to_html(&chars, index, depth) {
            out.push_str(&html);
            index += length;
        } else {
            if ch == '\n' {
                out.push_str("<br>");
            } else {
                push_escaped(&mut out, ch);
            }
            index += 1;
        }
    }
    out
}

fn run_length(chars: &[char], sign: char) -> usize {
    chars.iter().take_while(|&&ch| ch == sign).count()
}

/// Writes `code`, or its backticks when they are never closed, and returns what it read.
fn code_span_to_html(chars: &[char], out: &mut String) -> usize {
    let fence = run_length(chars, '`');
    let mut index = fence;
    while index < chars.len() {
        let run = run_length(&chars[index..], '`');
        if run == fence {
            let code: String = chars[fence..index].iter().collect();
            let code = code
                .strip_prefix(' ')
                .and_then(|code| code.strip_suffix(' '))
                .filter(|code| !code.trim().is_empty())
                .unwrap_or(&code);
            out.push_str(&format!("<code>{}</code>", escape_html(code)));
            return index + fence;
        }
        index += run.max(1);
    }
    out.extend(std::iter::repeat_n('`', fence));
    fence
}

fn is_address(chars: &[char]) -> bool {
    ["https://", "http://"].iter().any(|scheme| {
        chars.len() > scheme.len()
            && scheme
                .chars()
                .zip(chars)
                .all(|(left, right)| left == *right)
    })
}

fn anchor(address: &str, content: &str) -> String {
    format!("<a href=\"{}\">{content}</a>", escape_html(address))
}

/// `[text](address)`, `<address>` or an address on its own, and its length.
fn link_to_html(chars: &[char], depth: usize) -> Option<(String, usize)> {
    match chars[0] {
        '[' if depth < MAX_INLINE_DEPTH => {
            let middle = chars.windows(2).position(|pair| pair == [']', '('])?;
            let start = middle + 2;
            let end = start + chars[start..].iter().position(|&ch| ch == ')')?;
            let mut target = &chars[start..end];
            if let ['<', inside @ .., '>'] = target {
                target = inside;
            }
            if middle < 2 || !is_address(target) || target.iter().any(|ch| ch.is_whitespace()) {
                return None;
            }
            let label: String = chars[1..middle].iter().collect();
            let target: String = target.iter().collect();
            // A link holds no other link.
            let content = if label.contains("://") {
                escape_html(&label)
            } else {
                inline_to_html(&label, depth + 1)
            };
            Some((anchor(&target, &content), end + 1))
        }
        '<' if is_address(&chars[1..]) => {
            let end = chars.iter().position(|&ch| ch == '>')?;
            let target: String = chars[1..end].iter().collect();
            (!target.contains(char::is_whitespace))
                .then(|| (anchor(&target, &escape_html(&target)), end + 1))
        }
        'h' if is_address(chars) => {
            let mut end = chars
                .iter()
                .position(|ch| ch.is_whitespace() || matches!(ch, '<' | '>' | '"'))
                .unwrap_or(chars.len());
            while matches!(
                chars[end - 1],
                '.' | ',' | ':' | ';' | '!' | '?' | ')' | ']' | '\'' | '*' | '_' | '~' | '|'
            ) {
                end -= 1;
            }
            let target: String = chars[..end].iter().collect();
            Some((anchor(&target, &escape_html(&target)), end))
        }
        _ => None,
    }
}

/// The emphasis that starts at `index`, and its length.
fn mark_to_html(chars: &[char], index: usize, depth: usize) -> Option<(String, usize)> {
    if depth >= MAX_INLINE_DEPTH {
        return None;
    }
    let (sign, tag) = (chars[index], &chars[index..]);
    INLINE_MARKS.iter().find_map(|&(mark, name)| {
        let length = mark.len();
        if !mark.starts_with(sign) || run_length(tag, sign) < length {
            return None;
        }
        let before = index.checked_sub(1).map(|index| chars[index]);
        if mark == "_" && is_word(before) {
            return None;
        }
        let start = index + length;
        let end = mark_end(chars, start, sign, length)?;
        let inside: String = chars[start..end].iter().collect();
        let class = if name == "span" {
            " class=\"spoiler\""
        } else {
            ""
        };
        Some((
            format!(
                "<{name}{class}>{}</{name}>",
                inline_to_html(&inside, depth + 1)
            ),
            end + length - index,
        ))
    })
}

/// Where a mark is closed: on the same kind of run, right after a word.
fn mark_end(chars: &[char], start: usize, sign: char, length: usize) -> Option<usize> {
    let first = *chars.get(start)?;
    if first.is_whitespace() || (length == 1 && first == sign) {
        return None;
    }
    let mut index = start;
    while let Some(&ch) = chars.get(index) {
        if ch == '\\' {
            index += 2;
            continue;
        }
        if ch != sign {
            index += 1;
            continue;
        }
        let run = run_length(&chars[index..], sign);
        let closes = match length {
            1 => run != 2,
            _ => run >= 2,
        };
        let end = index + run.saturating_sub(length);
        let after = chars.get(index + run).copied();
        if closes
            && end > start
            && !chars[index - 1].is_whitespace()
            && !(sign == '_' && length == 1 && is_word(after))
        {
            return Some(end);
        }
        index += run;
    }
    None
}
