//! The fonts canvases are drawn with. `scripts/canvas-fonts.py` makes them from the
//! ones the editor loads.

use std::sync::{Arc, LazyLock};

use disblock_program::CanvasFont;
use resvg::usvg::FontdbResolver;
use resvg::usvg::fontdb::{Database, Source};
use skrifa::charmap::Charmap;
use skrifa::instance::{LocationRef, Size};
use skrifa::metrics::GlyphMetrics;
use skrifa::{FontRef, MetadataProvider};

/// Fonts for the scripts and emojis the embedded ones lack: the Docker image
/// installs them.
const FALLBACK_FONTS: &str = "/usr/share/fonts";

struct Font {
    data: &'static [u8],
    charmap: Charmap<'static>,
    glyphs: GlyphMetrics<'static>,
    units_per_em: f32,
}

impl Font {
    fn new(data: &'static [u8]) -> Self {
        let font = FontRef::new(data).expect("embedded fonts are valid");
        let (size, location) = (Size::unscaled(), LocationRef::default());
        Self {
            data,
            charmap: font.charmap(),
            glyphs: font.glyph_metrics(size, location),
            units_per_em: f32::from(font.metrics(size, location).units_per_em),
        }
    }
}

/// The regular and bold styles of each family.
struct Fonts {
    inter: [Font; 2],
    bricolage_grotesque: [Font; 2],
    instrument_sans: [Font; 2],
    jetbrains_mono: [Font; 2],
}

macro_rules! family {
    ($name:literal) => {
        [
            Font::new(include_bytes!(concat!(
                "../../assets/canvas-fonts/",
                $name,
                "-400.ttf"
            ))),
            Font::new(include_bytes!(concat!(
                "../../assets/canvas-fonts/",
                $name,
                "-700.ttf"
            ))),
        ]
    };
}

static FONTS: LazyLock<Fonts> = LazyLock::new(|| Fonts {
    inter: family!("inter"),
    bricolage_grotesque: family!("bricolage-grotesque"),
    instrument_sans: family!("instrument-sans"),
    jetbrains_mono: family!("jetbrains-mono"),
});

/// Finds the glyphs of a text: in its own font, then in any that has them.
pub(super) static RESOLVER: LazyLock<FontdbResolver> = LazyLock::new(|| {
    FontdbResolver::new(|| {
        let fonts = &*FONTS;
        let mut db = Database::new();
        for font in fonts
            .inter
            .iter()
            .chain(&fonts.bricolage_grotesque)
            .chain(&fonts.instrument_sans)
            .chain(&fonts.jetbrains_mono)
        {
            db.load_font_source(Source::Binary(Arc::new(font.data)));
        }
        db.load_fonts_dir(FALLBACK_FONTS);
        if cfg!(target_os = "macos") {
            db.load_system_fonts();
        }
        db
    })
});

pub(super) const fn family_name(font: CanvasFont) -> &'static str {
    match font {
        CanvasFont::Inter => "Inter",
        CanvasFont::BricolageGrotesque => "Bricolage Grotesque",
        CanvasFont::InstrumentSans => "Instrument Sans",
        CanvasFont::JetbrainsMono => "JetBrains Mono",
    }
}

/// Width of a text in one line, for a font size of 1.
pub(super) fn text_width(text: &str, font: CanvasFont, bold: bool) -> f32 {
    let fonts = &*FONTS;
    let styles = match font {
        CanvasFont::Inter => &fonts.inter,
        CanvasFont::BricolageGrotesque => &fonts.bricolage_grotesque,
        CanvasFont::InstrumentSans => &fonts.instrument_sans,
        CanvasFont::JetbrainsMono => &fonts.jetbrains_mono,
    };
    let style = &styles[usize::from(bold)];
    text.chars()
        .map(|c| {
            style
                .charmap
                .map(c)
                .and_then(|glyph| style.glyphs.advance_width(glyph))
                .map_or_else(|| fallback_width(c), |advance| advance / style.units_per_em)
        })
        .sum()
}

/// About the width another font gives a character.
const fn fallback_width(c: char) -> f32 {
    match c {
        // Joiners, variation selectors and skin tones change the glyph before.
        '\u{200b}'..='\u{200f}'
        | '\u{0300}'..='\u{036f}'
        | '\u{fe00}'..='\u{fe0f}'
        | '\u{1f3fb}'..='\u{1f3ff}'
        | '\u{e0000}'..='\u{e007f}' => 0.0,
        '\u{1f000}'..='\u{1faff}' => 1.25,
        '\u{1100}'.. => 1.0,
        _ => 0.6,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn measures_the_embedded_fonts() {
        assert_eq!(text_width("", CanvasFont::Inter, false), 0.0);
        let regular = text_width("Welcome", CanvasFont::Inter, false);
        let bold = text_width("Welcome", CanvasFont::Inter, true);
        assert!(regular > 3.0 && regular < bold && bold < 6.0);
        let mono = text_width("iiii", CanvasFont::JetbrainsMono, false);
        assert!((mono - text_width("MMMM", CanvasFont::JetbrainsMono, false)).abs() < 0.001);
    }

    #[test]
    fn counts_a_joined_emoji_once_per_symbol() {
        assert_eq!(text_width("👍\u{1f3fd}", CanvasFont::Inter, false), 1.25);
    }
}
