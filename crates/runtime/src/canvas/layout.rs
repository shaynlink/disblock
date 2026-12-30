//! Where the lines of a text go. The editor lays texts out with the
//! same rules (`web/src/canvas/layout.ts`), so an image looks the same there
//! and on Discord: change both together.

use disblock_program::CanvasFont;

use super::fonts;

/// Height of a line, for a font size of 1.
pub(super) const LINE_HEIGHT: f32 = 1.25;
/// From the top of a line to the foot of its letters, for a font size of 1.
pub(super) const BASELINE: f32 = 0.95;
const MIN_SIZE: u32 = 8;

#[derive(Debug, PartialEq, Eq)]
pub(super) struct TextLayout {
    pub(super) size: u32,
    pub(super) lines: Vec<String>,
}

/// Wraps a text at its size, or at the largest smaller one that fits in
/// `width` by `height`.
pub(super) fn fit_text(
    text: &str,
    font: CanvasFont,
    bold: bool,
    size: u32,
    width: u32,
    height: u32,
) -> TextLayout {
    let text = printable(text);
    let mut size = size.max(MIN_SIZE);
    loop {
        // Half a pixel of tolerance keeps roundings from shrinking a text
        // whose frame was drawn around it.
        let max_width = (width as f32 + 0.5) / size as f32;
        let (lines, wraps) = wrap(&text, max_width, |part| fonts::text_width(part, font, bold));
        let fits = wraps && lines.len() as f32 * LINE_HEIGHT * size as f32 <= height as f32 + 0.5;
        if fits || size <= MIN_SIZE {
            return TextLayout { size, lines };
        }
        size = (size - (size / 20).max(1)).max(MIN_SIZE);
    }
}

/// XML refuses most control characters, and none of them shows.
fn printable(text: &str) -> String {
    text.chars()
        .filter(|&c| c == '\n' || !(c.is_control() || matches!(c, '\u{fffe}' | '\u{ffff}')))
        .collect()
}

/// Breaks a text at its spaces. The flag says whether every word fits.
fn wrap(text: &str, max_width: f32, width: impl Fn(&str) -> f32) -> (Vec<String>, bool) {
    let mut lines = Vec::new();
    let mut fits = true;
    for paragraph in text.split('\n') {
        let mut line = String::new();
        for word in paragraph.split(' ').filter(|word| !word.is_empty()) {
            let longer = if line.is_empty() {
                word.to_owned()
            } else {
                format!("{line} {word}")
            };
            if width(&longer) <= max_width {
                line = longer;
                continue;
            }
            fits &= width(word) <= max_width;
            let full = std::mem::replace(&mut line, word.to_owned());
            if !full.is_empty() {
                lines.push(full);
            }
        }
        lines.push(line);
    }
    (lines, fits)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn lines(text: &str, max_width: f32) -> (Vec<String>, bool) {
        wrap(text, max_width, |part| part.chars().count() as f32)
    }

    #[test]
    fn wraps_at_spaces_and_keeps_line_breaks() {
        let (wrapped, fits) = lines("one two three\n\nfour", 7.0);
        assert_eq!(wrapped, ["one two", "three", "", "four"]);
        assert!(fits);
        assert_eq!(
            lines("a verylongname b", 5.0),
            (
                vec!["a".to_owned(), "verylongname".to_owned(), "b".to_owned()],
                false
            )
        );
    }

    #[test]
    fn shrinks_a_text_too_large_for_its_frame() {
        let short = fit_text("Ada", CanvasFont::Inter, true, 60, 400, 80);
        assert_eq!(short.size, 60);
        let long = fit_text(
            "AVeryLongDiscordUserNameWithoutSpaces",
            CanvasFont::Inter,
            true,
            60,
            400,
            80,
        );
        assert!(long.size < 60, "{long:?}");
        assert_eq!(long.lines.len(), 1);
    }

    #[test]
    fn drops_characters_no_document_can_hold() {
        let layout = fit_text("a\u{0}b\u{7}\nc", CanvasFont::Inter, false, 20, 400, 80);
        assert_eq!(layout.lines, ["ab", "c"]);
    }
}
