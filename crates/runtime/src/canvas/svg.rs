//! A canvas as an SVG document. The editor draws the same one
//! (`web/src/components/canvas/CanvasSvg.tsx`): change both together.

use std::fmt::{self, Write as _};

use disblock_program::{
    Align, Canvas, CanvasElement, ImageFit, ImageMask, PATH_SCALE, Paint, Shadow, Shape,
};

use super::fonts;
use super::layout::{BASELINE, LINE_HEIGHT, fit_text};

/// What stands for an image that could not be loaded.
const MISSING_IMAGE_COLOR: &str = "#4E5058";

/// The frame of an element.
#[derive(Clone, Copy)]
struct Frame {
    x: f32,
    y: f32,
    width: f32,
    height: f32,
}

impl Frame {
    const fn of(element: &CanvasElement) -> Self {
        Self {
            x: element.x.get(),
            y: element.y.get(),
            width: element.width.get(),
            height: element.height.get(),
        }
    }

    fn center(self) -> (f32, f32) {
        (self.x + self.width / 2.0, self.y + self.height / 2.0)
    }

    fn is_empty(self) -> bool {
        self.width <= 0.0 || self.height <= 0.0
    }

    fn smaller_side(self) -> f32 {
        self.width.min(self.height)
    }

    fn inset(self, by: f32) -> Self {
        Self {
            x: self.x + by,
            y: self.y + by,
            width: self.width - 2.0 * by,
            height: self.height - 2.0 * by,
        }
    }

    fn attributes(self) -> String {
        format!(
            r#"x="{}" y="{}" width="{}" height="{}""#,
            self.x, self.y, self.width, self.height
        )
    }
}

/// The shapes filled up to their frame, with their border inside.
#[derive(Clone, Copy)]
enum Outline {
    Rectangle { radius: f32 },
    Ellipse,
}

impl Outline {
    /// The start of the tag that draws the shape.
    fn tag(self, frame: Frame) -> String {
        match self {
            Self::Rectangle { radius } => format!(
                r#"<rect {} rx="{}""#,
                frame.attributes(),
                radius.clamp(0.0, frame.smaller_side() / 2.0)
            ),
            Self::Ellipse => {
                let (x, y) = frame.center();
                format!(
                    r#"<ellipse cx="{x}" cy="{y}" rx="{}" ry="{}""#,
                    frame.width / 2.0,
                    frame.height / 2.0
                )
            }
        }
    }

    fn inset(self, by: f32) -> Self {
        match self {
            Self::Rectangle { radius } => Self::Rectangle {
                radius: (radius - by).max(0.0),
            },
            Self::Ellipse => Self::Ellipse,
        }
    }
}

/// Draws a resolved canvas. `has_image` tells which addresses were loaded: the
/// document names those images by their position among [`Canvas::image_urls`].
pub(super) fn canvas_svg(canvas: &Canvas, has_image: impl Fn(usize) -> bool) -> String {
    let mut document = Document::default();
    if let Some(background) = &canvas.background {
        let frame = Frame {
            x: 0.0,
            y: 0.0,
            width: canvas.width as f32,
            height: canvas.height as f32,
        };
        let fill = document.paint(background, frame);
        document.push(format_args!(
            r#"<rect {} fill="{fill}"/>"#,
            frame.attributes()
        ));
    }
    let mut images = 0;
    for element in &canvas.elements {
        let image = if matches!(element.shape, Shape::Image { .. }) {
            images += 1;
            has_image(images - 1).then_some(images - 1)
        } else {
            None
        };
        document.element(element, image);
    }
    format!(
        r#"<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}"><defs>{}</defs>{}</svg>"#,
        document.defs,
        document.body,
        width = canvas.width,
        height = canvas.height,
    )
}

#[derive(Default)]
struct Document {
    defs: String,
    body: String,
    /// Definitions so far, to name the next one.
    ids: usize,
}

impl Document {
    fn push(&mut self, text: fmt::Arguments<'_>) {
        self.body.write_fmt(text).expect("writing to a string");
    }

    fn define(&mut self, text: fmt::Arguments<'_>) {
        self.defs.write_fmt(text).expect("writing to a string");
    }

    fn id(&mut self) -> String {
        self.ids += 1;
        format!("d{}", self.ids)
    }

    /// The `fill` or `stroke` of a paint spread over `frame`.
    fn paint(&mut self, paint: &Paint, frame: Frame) -> String {
        let (x, y) = frame.center();
        let (from, to, placed) = match paint {
            Paint::Solid { color } => return color.clone(),
            Paint::Linear { from, to, angle } => {
                let (sin, cos) = angle.get().to_radians().sin_cos();
                let half = (frame.width * cos.abs() + frame.height * sin.abs()) / 2.0;
                let placed = format!(
                    r#"linearGradient x1="{}" y1="{}" x2="{}" y2="{}""#,
                    x - cos * half,
                    y - sin * half,
                    x + cos * half,
                    y + sin * half,
                );
                (from, to, placed)
            }
            Paint::Radial { from, to } => {
                let placed = format!(
                    r#"radialGradient cx="0" cy="0" r="1" gradientTransform="translate({x} {y}) scale({} {})""#,
                    (frame.width / 2.0).max(0.5),
                    (frame.height / 2.0).max(0.5),
                );
                (from, to, placed)
            }
        };
        let id = self.id();
        let tag = if matches!(paint, Paint::Radial { .. }) {
            "radialGradient"
        } else {
            "linearGradient"
        };
        self.define(format_args!(
            r#"<{placed} id="{id}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="{from}"/><stop offset="1" stop-color="{to}"/></{tag}>"#
        ));
        format!("url(#{id})")
    }

    fn element(&mut self, element: &CanvasElement, image: Option<usize>) {
        let frame = Frame::of(element);
        if frame.is_empty() && !matches!(element.shape, Shape::Path { .. }) {
            return;
        }
        let shadow = element.shadow.as_ref().map_or_else(String::new, |shadow| {
            let border = element.stroke.as_ref().map_or(0.0, |it| it.width.get());
            let id = self.shadow(shadow, frame, border);
            format!(r#" filter="url(#{id})""#)
        });
        let (x, y) = frame.center();
        self.push(format_args!(
            r#"<g opacity="{}"{shadow}><g transform="rotate({} {x} {y})">"#,
            element.opacity.get() / 100.0,
            element.rotation.get(),
        ));
        self.shape(element, frame, image);
        self.body.push_str("</g></g>");
    }

    /// Defines a shadow, over a region wide enough for any rotation.
    fn shadow(&mut self, shadow: &Shadow, frame: Frame, border: f32) -> String {
        let (dx, dy, blur) = (shadow.x.get(), shadow.y.get(), shadow.blur.get());
        let (x, y) = frame.center();
        let reach =
            frame.width.hypot(frame.height) * 0.625 + border + 2.0 * blur + dx.abs().max(dy.abs());
        let id = self.id();
        self.define(format_args!(
            r#"<filter id="{id}" filterUnits="userSpaceOnUse" x="{}" y="{}" width="{size}" height="{size}" color-interpolation-filters="sRGB"><feDropShadow dx="{dx}" dy="{dy}" stdDeviation="{}" flood-color="{}"/></filter>"#,
            x - reach,
            y - reach,
            blur / 2.0,
            shadow.color,
            size = 2.0 * reach,
        ));
        id
    }

    fn shape(&mut self, element: &CanvasElement, frame: Frame, image: Option<usize>) {
        let fill = match &element.fill {
            Some(fill) => self.paint(fill, frame),
            None => "none".to_owned(),
        };
        match &element.shape {
            Shape::Rectangle { radius } => {
                let outline = Outline::Rectangle {
                    radius: radius.get(),
                };
                self.push(format_args!(r#"{} fill="{fill}"/>"#, outline.tag(frame)));
                self.border(element, outline, frame);
            }
            Shape::Ellipse => {
                let outline = Outline::Ellipse;
                self.push(format_args!(r#"{} fill="{fill}"/>"#, outline.tag(frame)));
                self.border(element, outline, frame);
            }
            Shape::Image {
                url: _,
                fit,
                mask,
                radius,
            } => {
                let outline = match mask {
                    ImageMask::Rectangle => Outline::Rectangle {
                        radius: radius.get(),
                    },
                    ImageMask::Ellipse => Outline::Ellipse,
                };
                let behind = match (&element.fill, image) {
                    (None, None) => MISSING_IMAGE_COLOR,
                    _ => &fill,
                };
                self.push(format_args!(r#"{} fill="{behind}"/>"#, outline.tag(frame)));
                if let Some(image) = image {
                    let id = self.id();
                    self.define(format_args!(
                        r#"<clipPath id="{id}">{}/></clipPath>"#,
                        outline.tag(frame)
                    ));
                    self.push(format_args!(
                        r#"<g clip-path="url(#{id})"><image {} preserveAspectRatio="xMidYMid {}" href="{image}"/></g>"#,
                        frame.attributes(),
                        match fit {
                            ImageFit::Cover => "slice",
                            ImageFit::Contain => "meet",
                        }
                    ));
                }
                self.border(element, outline, frame);
            }
            Shape::Arc {
                start,
                sweep,
                thickness,
                rounded,
            } => {
                let thickness = thickness.get().min(frame.smaller_side() / 2.0);
                let Some(line) = arc(frame.inset(thickness / 2.0), start.get(), sweep.get()) else {
                    return;
                };
                let cap = if *rounded { "round" } else { "butt" };
                self.push(format_args!(
                    r#"{line} fill="none" stroke="{fill}" stroke-width="{thickness}" stroke-linecap="{cap}"/>"#
                ));
            }
            Shape::Path {
                points,
                closed,
                smooth,
            } => {
                let (stroke, width) = self.stroke(element);
                self.push(format_args!(
                    r#"<path d="{}" fill="{fill}" stroke="{stroke}" stroke-width="{width}" stroke-linecap="round" stroke-linejoin="round"/>"#,
                    path(points, frame, *closed, *smooth)
                ));
            }
            Shape::Text {
                text,
                font,
                bold,
                size,
                align,
                vertical_align,
            } => {
                let layout = fit_text(
                    text,
                    *font,
                    *bold,
                    size.get() as u32,
                    frame.width as u32,
                    frame.height as u32,
                );
                let size = layout.size as f32;
                let free = frame.height - layout.lines.len() as f32 * LINE_HEIGHT * size;
                let top = frame.y
                    + match vertical_align {
                        Align::Start => 0.0,
                        Align::Center => free / 2.0,
                        Align::End => free,
                    };
                let (x, anchor) = match align {
                    Align::Start => (frame.x, "start"),
                    Align::Center => (frame.x + frame.width / 2.0, "middle"),
                    Align::End => (frame.x + frame.width, "end"),
                };
                let (stroke, width) = self.stroke(element);
                for (line, text) in layout.lines.iter().enumerate() {
                    self.push(format_args!(
                        r#"<text x="{x}" y="{}" text-anchor="{anchor}" font-family="{}" font-weight="{}" font-size="{size}" fill="{fill}" stroke="{stroke}" stroke-width="{}" stroke-linejoin="round" paint-order="stroke">{}</text>"#,
                        top + (line as f32 * LINE_HEIGHT + BASELINE) * size,
                        fonts::family_name(*font),
                        if *bold { 700 } else { 400 },
                        // Half of it is hidden behind the letters.
                        width * 2.0,
                        escape(text),
                    ));
                }
            }
        }
    }

    fn stroke(&mut self, element: &CanvasElement) -> (String, f32) {
        match &element.stroke {
            Some(stroke) if stroke.width.get() > 0.0 => (stroke.color.clone(), stroke.width.get()),
            _ => ("none".to_owned(), 0.0),
        }
    }

    /// Draws the border of a shape, inside its frame.
    fn border(&mut self, element: &CanvasElement, outline: Outline, frame: Frame) {
        let (color, width) = self.stroke(element);
        let width = width.min(frame.smaller_side() / 2.0);
        if width > 0.0 {
            let half = width / 2.0;
            self.push(format_args!(
                r#"{} fill="none" stroke="{color}" stroke-width="{width}"/>"#,
                outline.inset(half).tag(frame.inset(half))
            ));
        }
    }
}

/// The start of the tag of an arc along the ellipse in `frame`. Angles go
/// clockwise from the top.
fn arc(frame: Frame, start: f32, sweep: f32) -> Option<String> {
    if sweep == 0.0 {
        return None;
    }
    if sweep.abs() >= 360.0 {
        return Some(Outline::Ellipse.tag(frame));
    }
    let (x, y) = frame.center();
    let (rx, ry) = (frame.width / 2.0, frame.height / 2.0);
    let at = |degrees: f32| {
        let (sin, cos) = degrees.to_radians().sin_cos();
        (x + rx * sin, y - ry * cos)
    };
    let (from_x, from_y) = at(start);
    let (to_x, to_y) = at(start + sweep);
    Some(format!(
        r#"<path d="M{from_x} {from_y}A{rx} {ry} 0 {} {} {to_x} {to_y}""#,
        u8::from(sweep.abs() > 180.0),
        u8::from(sweep > 0.0),
    ))
}

/// The line through the points, whose positions are relative to the frame.
fn path(points: &[[i32; 2]], frame: Frame, closed: bool, smooth: bool) -> String {
    let scale = PATH_SCALE as f32;
    let points: Vec<(f32, f32)> = points
        .iter()
        .map(|&[x, y]| {
            (
                frame.x + x as f32 / scale * frame.width,
                frame.y + y as f32 / scale * frame.height,
            )
        })
        .collect();
    let count = points.len();
    // Beyond its ends, a closed line goes around and an open one stays there.
    let at = |index: usize, offset: isize| {
        let position = index as isize + offset;
        points[if closed {
            position.rem_euclid(count as isize) as usize
        } else {
            position.clamp(0, count as isize - 1) as usize
        }]
    };
    let mut line = format!("M{} {}", points[0].0, points[0].1);
    for index in 0..count - usize::from(!closed) {
        let (x, y) = at(index, 1);
        if smooth {
            let (before, from, after) = (at(index, -1), at(index, 0), at(index, 2));
            write!(
                line,
                "C{} {} {} {} {x} {y}",
                from.0 + (x - before.0) / 6.0,
                from.1 + (y - before.1) / 6.0,
                x - (after.0 - from.0) / 6.0,
                y - (after.1 - from.1) / 6.0,
            )
        } else {
            write!(line, "L{x} {y}")
        }
        .expect("writing to a string");
    }
    if closed {
        line.push('Z');
    }
    line
}

fn escape(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

#[cfg(test)]
mod tests {
    use super::*;

    const FRAME: Frame = Frame {
        x: 10.0,
        y: 20.0,
        width: 100.0,
        height: 200.0,
    };

    #[test]
    fn places_points_in_their_frame() {
        let points = [[0, 0], [1_000, 500], [0, 1_000]];
        assert_eq!(path(&points, FRAME, false, false), "M10 20L110 120L10 220");
        assert_eq!(
            path(&points, FRAME, true, false),
            "M10 20L110 120L10 220L10 20Z"
        );
        assert_eq!(
            path(
                &points[..2],
                Frame {
                    x: 0.0,
                    y: 0.0,
                    width: 60.0,
                    height: 120.0
                },
                false,
                true
            ),
            "M0 0C10 10 50 50 60 60"
        );
    }

    #[test]
    fn draws_arcs_clockwise_from_the_top() {
        assert_eq!(arc(FRAME, 0.0, 0.0), None);
        let half = arc(FRAME, 0.0, 180.0).expect("an arc");
        assert!(
            half.starts_with(r#"<path d="M60 20A50 100 0 0 1 "#),
            "{half}"
        );
        assert!(half.ends_with(r#" 220""#), "{half}");
        assert!(
            arc(FRAME, 90.0, -400.0)
                .expect("a ring")
                .starts_with("<ellipse")
        );
    }

    #[test]
    fn escapes_names_that_look_like_markup() {
        assert_eq!(
            escape("<image href='/etc/passwd'/> & co"),
            "&lt;image href='/etc/passwd'/&gt; &amp; co"
        );
    }
}
