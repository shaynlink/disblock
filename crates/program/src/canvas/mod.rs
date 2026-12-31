//! Canvases: images the user draws in the editor, and blocks send with their
//! own values.
//!
//! A canvas names the arguments it takes. Its texts hold `{formulas}` and its
//! measures can be formulas, so a bar can be `400 * progress(xp, goal)` wide.
//! [`CanvasCall::resolve`] works them out; the caller draws the result.

mod formula;
mod french;
#[cfg(test)]
mod tests;

use std::collections::{BTreeMap, BTreeSet, HashSet};
use std::sync::Arc;

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use thiserror::Error;

use crate::media::media_id;
use crate::template::MAX_MESSAGE_LEN;

pub use formula::{Formula, FormulaError, FormulaValue};
use formula::{Piece, pieces};

pub const MAX_CANVASES: usize = 25;
pub const MIN_CANVAS_SIDE: u32 = 16;
pub const MAX_CANVAS_SIDE: u32 = 2_048;
pub const MAX_CANVAS_ARGS: usize = 20;
pub const MAX_CANVAS_ELEMENTS: usize = 100;
/// Images are held in memory while the canvas is drawn.
pub const MAX_CANVAS_IMAGES: usize = 8;
/// Blurring a shadow takes as long as drawing dozens of shapes.
pub const MAX_CANVAS_SHADOWS: usize = 12;
pub const MAX_CANVAS_NAME_LEN: usize = 64;
pub const MAX_CANVAS_ARG_NAME_LEN: usize = 32;
pub const MAX_CANVAS_TEXT_LEN: usize = 1_000;
pub const MAX_CANVAS_PATH_POINTS: usize = 500;
/// Canvases in one message.
pub const MAX_MESSAGE_CANVASES: usize = 4;
/// The largest canvas, in pixels, that a run draws without costing more. It
/// covers the usual welcome cards.
const INCLUDED_CANVAS_PIXELS: u32 = 500_000;
/// The largest canvas, in pixels, that costs a single unit more.
const LARGE_CANVAS_PIXELS: u32 = 2_000_000;
/// Blocks name the file of a canvas as if it always had this format. The bot
/// renames it when it saves the canvas in another one.
pub const CANVAS_EXTENSION: &str = ".webp";
/// As long as any text a block can give.
const MAX_CANVAS_ARG_LEN: usize = MAX_MESSAGE_LEN;

/// Path points are positions in their frame: from 0 to this, on both axes.
pub const PATH_SCALE: i32 = 1_000;
/// Shown in place of a colour that is none.
const FALLBACK_COLOR: &str = "#4E5058";

const FAR: i32 = 10_000;
const POSITION: (i32, i32) = (-FAR, FAR);
const SIZE: (i32, i32) = (0, FAR);
const ANGLE: (i32, i32) = (-36_000, 36_000);
const OPACITY: (i32, i32) = (0, 100);
const FONT_SIZE: (i32, i32) = (1, 1_000);
const STROKE: (i32, i32) = (0, 500);
const BLUR: (i32, i32) = (0, 60);
const SHADOW_OFFSET: (i32, i32) = (-200, 200);

/// A number, or the formula that gives it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged)]
pub enum Measure {
    Fixed(i32),
    Formula(String),
}

impl Default for Measure {
    fn default() -> Self {
        Self::Fixed(0)
    }
}

impl Measure {
    const fn opaque() -> Self {
        Self::Fixed(100)
    }

    /// The number, once the canvas is resolved. A formula left is 0.
    #[must_use]
    pub const fn get(&self) -> f32 {
        match self {
            Self::Fixed(number) => *number as f32,
            Self::Formula(_) => 0.0,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Canvas {
    pub id: String,
    pub name: String,
    pub width: u32,
    pub height: u32,
    /// Transparent without one.
    #[serde(default)]
    pub background: Option<Paint>,
    #[serde(default)]
    pub args: Vec<CanvasArg>,
    /// From the one at the back to the one in front.
    #[serde(default)]
    pub elements: Vec<CanvasElement>,
}

impl Canvas {
    /// The compute units that drawing and sending it adds to a run. Only its
    /// size counts, so that the owner of the bot knows it beforehand.
    #[must_use]
    pub const fn extra_units(&self) -> i32 {
        let pixels = self.width.saturating_mul(self.height);
        if pixels <= INCLUDED_CANVAS_PIXELS {
            0
        } else if pixels <= LARGE_CANVAS_PIXELS {
            1
        } else {
            2
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum CanvasArgKind {
    Text,
    /// Anything that is no number counts as 0.
    Number,
    /// An image address.
    Image,
    Color,
}

/// A value the block that sends the canvas gives it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct CanvasArg {
    pub name: String,
    pub kind: CanvasArgKind,
    /// Used when the block gives nothing. Holds placeholders, like a message.
    #[serde(default)]
    pub default: String,
}

/// Colours are `#RRGGBB`, `#RRGGBBAA` or a template giving one.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
pub enum Paint {
    Solid {
        color: String,
    },
    Linear {
        from: String,
        to: String,
        /// Degrees, clockwise from left to right.
        #[serde(default)]
        angle: Measure,
    },
    /// From the centre to the edges.
    Radial {
        from: String,
        to: String,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Stroke {
    pub color: String,
    pub width: Measure,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Shadow {
    pub color: String,
    #[serde(default)]
    pub x: Measure,
    #[serde(default)]
    pub y: Measure,
    #[serde(default)]
    pub blur: Measure,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct CanvasElement {
    pub x: Measure,
    pub y: Measure,
    pub width: Measure,
    pub height: Measure,
    /// Degrees, clockwise around the centre.
    #[serde(default)]
    pub rotation: Measure,
    /// From 0 to 100.
    #[serde(default = "Measure::opaque")]
    pub opacity: Measure,
    /// A formula: the element is drawn when its result is neither 0 nor empty.
    #[serde(default)]
    pub visible_if: Option<String>,
    #[serde(default)]
    pub fill: Option<Paint>,
    #[serde(default)]
    pub stroke: Option<Stroke>,
    #[serde(default)]
    pub shadow: Option<Shadow>,
    pub shape: Shape,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
pub enum Shape {
    Text {
        text: String,
        #[serde(default)]
        font: CanvasFont,
        #[serde(default)]
        bold: bool,
        /// Shrunk when the text does not fit in its frame.
        size: Measure,
        #[serde(default)]
        align: Align,
        #[serde(default)]
        vertical_align: Align,
    },
    /// Drawn over the fill, inside the stroke.
    Image {
        url: String,
        #[serde(default)]
        fit: ImageFit,
        #[serde(default)]
        mask: ImageMask,
        /// Corners of a rectangle mask.
        #[serde(default)]
        radius: Measure,
    },
    Rectangle {
        #[serde(default)]
        radius: Measure,
    },
    Ellipse,
    /// Part of a ring, or of a disc when it is as thick as its radius.
    Arc {
        /// Degrees, clockwise from the top.
        #[serde(default)]
        start: Measure,
        sweep: Measure,
        thickness: Measure,
        #[serde(default)]
        rounded: bool,
    },
    /// A line, a polygon or a freehand drawing.
    Path {
        points: Vec<[i32; 2]>,
        #[serde(default)]
        closed: bool,
        /// Curves through the points instead of straight lines.
        #[serde(default)]
        smooth: bool,
    },
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum CanvasFont {
    #[default]
    Inter,
    BricolageGrotesque,
    InstrumentSans,
    JetbrainsMono,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Align {
    /// Left, or top.
    #[default]
    Start,
    Center,
    End,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum ImageFit {
    /// Fills the frame, cut where it overflows.
    #[default]
    Cover,
    /// Shown whole.
    Contain,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum ImageMask {
    #[default]
    Rectangle,
    Ellipse,
}

#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum CanvasError {
    #[error("it needs a name of at most {MAX_CANVAS_NAME_LEN} characters")]
    InvalidName,
    #[error("its sides must be between {MIN_CANVAS_SIDE} and {MAX_CANVAS_SIDE} pixels")]
    InvalidSize,
    #[error("it can take at most {MAX_CANVAS_ARGS} arguments")]
    TooManyArgs,
    #[error("`{0}` is not a valid argument name: use letters, digits and _")]
    InvalidArgName(String),
    #[error("two arguments are named `{0}`")]
    DuplicateArg(String),
    #[error("the default value of `{0}` is too long")]
    DefaultTooLong(String),
    #[error("it can have at most {MAX_CANVAS_ELEMENTS} elements")]
    TooManyElements,
    #[error("it can show at most {MAX_CANVAS_IMAGES} images")]
    TooManyImages,
    #[error("at most {MAX_CANVAS_SHADOWS} elements can have a shadow")]
    TooManyShadows,
    #[error("background: {0}")]
    Background(ElementError),
    #[error("element {0}: {1}")]
    Element(usize, ElementError),
}

#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum ElementError {
    #[error("in `{0}`, {1}")]
    Formula(String, FormulaError),
    #[error("`{0}` is not a colour such as #5865F2")]
    InvalidColor(String),
    #[error("`{0}` is neither an image address starting with https:// nor an image of your Cloud")]
    InvalidImage(String),
    #[error("its text is longer than {MAX_CANVAS_TEXT_LEN} characters")]
    TextTooLong,
    #[error("a drawing has between 2 and {MAX_CANVAS_PATH_POINTS} points, inside its frame")]
    InvalidPath,
}

/// Reads or rewrites what every element holds: validating and resolving walk
/// the same fields, so neither can forget one.
trait Visitor {
    type Error;
    fn measure(&mut self, measure: &mut Measure, bounds: (i32, i32)) -> Result<(), Self::Error>;
    fn color(&mut self, color: &mut String) -> Result<(), Self::Error>;
    fn image(&mut self, url: &mut String) -> Result<(), Self::Error>;
    fn text(&mut self, text: &mut String) -> Result<(), Self::Error>;

    fn paint(&mut self, paint: &mut Paint) -> Result<(), Self::Error> {
        match paint {
            Paint::Solid { color } => self.color(color),
            Paint::Linear { from, to, angle } => {
                self.color(from)?;
                self.color(to)?;
                self.measure(angle, ANGLE)
            }
            Paint::Radial { from, to } => {
                self.color(from)?;
                self.color(to)
            }
        }
    }

    fn element(&mut self, element: &mut CanvasElement) -> Result<(), Self::Error> {
        let CanvasElement {
            x,
            y,
            width,
            height,
            rotation,
            opacity,
            visible_if: _,
            fill,
            stroke,
            shadow,
            shape,
        } = element;
        self.measure(x, POSITION)?;
        self.measure(y, POSITION)?;
        self.measure(width, SIZE)?;
        self.measure(height, SIZE)?;
        self.measure(rotation, ANGLE)?;
        self.measure(opacity, OPACITY)?;
        if let Some(fill) = fill {
            self.paint(fill)?;
        }
        if let Some(Stroke { color, width }) = stroke {
            self.color(color)?;
            self.measure(width, STROKE)?;
        }
        if let Some(Shadow { color, x, y, blur }) = shadow {
            self.color(color)?;
            self.measure(x, SHADOW_OFFSET)?;
            self.measure(y, SHADOW_OFFSET)?;
            self.measure(blur, BLUR)?;
        }
        match shape {
            Shape::Text { text, size, .. } => {
                self.text(text)?;
                self.measure(size, FONT_SIZE)
            }
            Shape::Image { url, radius, .. } => {
                self.image(url)?;
                self.measure(radius, SIZE)
            }
            Shape::Rectangle { radius } => self.measure(radius, SIZE),
            Shape::Arc {
                start,
                sweep,
                thickness,
                rounded: _,
            } => {
                self.measure(start, ANGLE)?;
                self.measure(sweep, ANGLE)?;
                self.measure(thickness, SIZE)
            }
            Shape::Ellipse | Shape::Path { .. } => Ok(()),
        }
    }
}

impl Canvas {
    /// Checks that the canvas can be drawn, whatever its arguments hold.
    pub(crate) fn check(&self) -> Result<(), CanvasError> {
        let name_len = self.name.trim().chars().count();
        if self.id.is_empty() || name_len == 0 || name_len > MAX_CANVAS_NAME_LEN {
            return Err(CanvasError::InvalidName);
        }
        let sides = MIN_CANVAS_SIDE..=MAX_CANVAS_SIDE;
        if !sides.contains(&self.width) || !sides.contains(&self.height) {
            return Err(CanvasError::InvalidSize);
        }
        if self.args.len() > MAX_CANVAS_ARGS {
            return Err(CanvasError::TooManyArgs);
        }
        let mut names = HashSet::new();
        for arg in &self.args {
            if !is_arg_name(&arg.name) {
                return Err(CanvasError::InvalidArgName(arg.name.clone()));
            }
            if !names.insert(arg.name.as_str()) {
                return Err(CanvasError::DuplicateArg(arg.name.clone()));
            }
            if arg.default.chars().count() > MAX_CANVAS_ARG_LEN {
                return Err(CanvasError::DefaultTooLong(arg.name.clone()));
            }
        }
        if self.elements.len() > MAX_CANVAS_ELEMENTS {
            return Err(CanvasError::TooManyElements);
        }
        if self.image_urls().count() > MAX_CANVAS_IMAGES {
            return Err(CanvasError::TooManyImages);
        }
        let shadows = self.elements.iter().filter(|it| it.shadow.is_some());
        if shadows.count() > MAX_CANVAS_SHADOWS {
            return Err(CanvasError::TooManyShadows);
        }

        let mut check = Check { names: &names };
        if let Some(background) = &self.background {
            check
                .paint(&mut background.clone())
                .map_err(CanvasError::Background)?;
        }
        for (index, element) in self.elements.iter().enumerate() {
            check
                .whole_element(element)
                .map_err(|error| CanvasError::Element(index + 1, error))?;
        }
        Ok(())
    }

    /// The addresses of the images it shows, in the order they are drawn.
    pub fn image_urls(&self) -> impl Iterator<Item = &str> {
        self.elements
            .iter()
            .filter_map(|element| match &element.shape {
                Shape::Image { url, .. } => Some(url.as_str()),
                _ => None,
            })
    }
}

/// Whether a formula can read an argument by this name.
fn is_arg_name(name: &str) -> bool {
    let mut chars = name.chars();
    chars
        .next()
        .is_some_and(|first| first.is_ascii_alphabetic() || first == '_')
        && chars.all(|c| c.is_ascii_alphanumeric() || c == '_')
        && name.len() <= MAX_CANVAS_ARG_NAME_LEN
        && !matches!(name, "and" | "or" | "not")
}

struct Check<'a> {
    names: &'a HashSet<&'a str>,
}

impl Check<'_> {
    fn whole_element(&mut self, element: &CanvasElement) -> Result<(), ElementError> {
        if let Some(condition) = &element.visible_if {
            self.formula(condition)?;
        }
        if let Shape::Path { points, .. } = &element.shape {
            let inside = |at: &i32| (0..=PATH_SCALE).contains(at);
            if !(2..=MAX_CANVAS_PATH_POINTS).contains(&points.len())
                || !points.iter().flatten().all(inside)
            {
                return Err(ElementError::InvalidPath);
            }
        }
        self.element(&mut element.clone())
    }

    fn formula(&self, source: &str) -> Result<(), ElementError> {
        let refused = |error| ElementError::Formula(source.to_owned(), error);
        let formula = Formula::parse(source).map_err(refused)?;
        match formula.unknown_name(&|name| self.names.contains(name)) {
            Some(name) => Err(refused(FormulaError::UnknownName(name.to_owned()))),
            None => Ok(()),
        }
    }

    /// Checks the formulas of a template, and tells whether it has any.
    fn template(&self, template: &str) -> Result<bool, ElementError> {
        let mut dynamic = false;
        for piece in pieces(template) {
            if let Piece::Formula(source) = piece {
                self.formula(source)?;
                dynamic = true;
            }
        }
        Ok(dynamic)
    }
}

impl Visitor for Check<'_> {
    type Error = ElementError;

    fn measure(&mut self, measure: &mut Measure, _: (i32, i32)) -> Result<(), ElementError> {
        match measure {
            Measure::Fixed(_) => Ok(()),
            Measure::Formula(source) => self.formula(source),
        }
    }

    fn color(&mut self, color: &mut String) -> Result<(), ElementError> {
        if self.template(color)? || is_color(color) {
            return Ok(());
        }
        Err(ElementError::InvalidColor(color.clone()))
    }

    fn image(&mut self, url: &mut String) -> Result<(), ElementError> {
        let too_long = url.chars().count() > MAX_CANVAS_ARG_LEN;
        let dynamic = self.template(url)?;
        // An empty address shows the fill, as an image that fails to load.
        let known = url.is_empty() || url.starts_with("https://") || media_id(url).is_some();
        if too_long || !(dynamic || known) {
            return Err(ElementError::InvalidImage(url.clone()));
        }
        Ok(())
    }

    fn text(&mut self, text: &mut String) -> Result<(), ElementError> {
        if text.chars().count() > MAX_CANVAS_TEXT_LEN {
            return Err(ElementError::TextTooLong);
        }
        self.template(text)?;
        Ok(())
    }
}

fn is_color(color: &str) -> bool {
    color.strip_prefix('#').is_some_and(|hex| {
        matches!(hex.len(), 6 | 8) && hex.bytes().all(|byte| byte.is_ascii_hexdigit())
    })
}

/// A canvas and the values a block gives it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CanvasCall {
    pub canvas: Arc<Canvas>,
    /// By argument name. A missing one reads as empty.
    pub args: BTreeMap<String, String>,
    /// The images of the Cloud the program names: the only ones shown.
    pub media: Arc<BTreeSet<String>>,
}

impl CanvasCall {
    /// The canvas as it is drawn: every formula is replaced by its result and
    /// hidden elements are gone.
    #[must_use]
    pub fn resolve(&self) -> Canvas {
        let values = self
            .canvas
            .args
            .iter()
            .map(|arg| {
                let text = self.args.get(&arg.name).cloned().unwrap_or_default();
                let value = FormulaValue::Text(text);
                let value = match arg.kind {
                    CanvasArgKind::Number => FormulaValue::Number(value.number()),
                    CanvasArgKind::Text | CanvasArgKind::Image | CanvasArgKind::Color => value,
                };
                (arg.name.as_str(), value)
            })
            .collect();
        let mut resolve = Resolve {
            values,
            media: &self.media,
        };
        let mut canvas = self.canvas.as_ref().clone();
        if let Some(background) = &mut canvas.background {
            let Ok(()) = resolve.paint(background);
        }
        canvas.elements.retain(|element| {
            element
                .visible_if
                .as_deref()
                .is_none_or(|condition| resolve.evaluate(condition).is_true())
        });
        for element in &mut canvas.elements {
            element.visible_if = None;
            let Ok(()) = resolve.element(element);
        }
        canvas
    }
}

struct Resolve<'a> {
    values: BTreeMap<&'a str, FormulaValue>,
    media: &'a BTreeSet<String>,
}

impl Resolve<'_> {
    /// The canvas was checked: a formula that cannot be read gives 0.
    fn evaluate(&self, source: &str) -> FormulaValue {
        Formula::parse(source).map_or(FormulaValue::Number(0.0), |formula| {
            formula.evaluate(&|name| self.values.get(name).cloned())
        })
    }

    fn render(&self, template: &mut String, max_chars: usize) {
        let rendered: String = pieces(template)
            .into_iter()
            .map(|piece| match piece {
                Piece::Text(text) => text.to_owned(),
                Piece::Formula(source) => self.evaluate(source).text(),
            })
            .collect();
        *template = rendered.chars().take(max_chars).collect();
    }
}

impl Visitor for Resolve<'_> {
    type Error = std::convert::Infallible;

    fn measure(
        &mut self,
        measure: &mut Measure,
        (min, max): (i32, i32),
    ) -> Result<(), Self::Error> {
        let number = match measure {
            Measure::Fixed(number) => f64::from(*number),
            Measure::Formula(source) => self.evaluate(source).number(),
        };
        let rounded = (number + 0.5).floor();
        *measure = Measure::Fixed(rounded.clamp(f64::from(min), f64::from(max)) as i32);
        Ok(())
    }

    fn color(&mut self, color: &mut String) -> Result<(), Self::Error> {
        self.render(color, MAX_CANVAS_ARG_LEN);
        if !is_color(color) {
            FALLBACK_COLOR.clone_into(color);
        }
        Ok(())
    }

    fn image(&mut self, url: &mut String) -> Result<(), Self::Error> {
        self.render(url, MAX_CANVAS_ARG_LEN);
        if media_id(url).is_some_and(|id| !self.media.contains(id)) {
            url.clear();
        }
        Ok(())
    }

    fn text(&mut self, text: &mut String) -> Result<(), Self::Error> {
        self.render(text, MAX_CANVAS_TEXT_LEN);
        Ok(())
    }
}
