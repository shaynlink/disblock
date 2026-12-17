//! Draws canvases, the images bots send with the values of each message.

mod fonts;
mod layout;
mod svg;

use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;

use disblock_program::{Canvas, CanvasCall, French, MAX_MESSAGE_CANVASES, Shape};
use resvg::tiny_skia::{Pixmap, Transform};
use resvg::usvg::{ImageHrefResolver, ImageKind, Options, Resolvers, Tree};
use thiserror::Error;
use tokio::sync::{Semaphore, SemaphorePermit};
use tokio::task::JoinSet;
use uuid::Uuid;

use super::outbound;
use super::pictures::{CACHE_BYTES, CloudImage, Pictures, cloud_id};
use disblock_core::storage::MAX_FILE_BYTES;

const IMAGE_TIMEOUT: Duration = Duration::from_secs(4);
const MAX_IMAGE_BYTES: usize = MAX_FILE_BYTES;
const MAX_IMAGE_SIDE: usize = 4_096;
const MAX_IMAGE_PIXELS: usize = 8_000_000;
const JPEG_QUALITY: u8 = 90;
/// Discord takes 10 MiB of files, for a message of several canvases at most.
const MAX_LOSSLESS_BYTES: usize = 10 * 1024 * 1024 / MAX_MESSAGE_CANVASES;

const KIB: usize = 1_024;
/// What images can take in memory across every bot.
const TOTAL_KIB: u32 = 128 * 1_024;
/// What is left for the messages being sent, next to the images kept between
/// them. No message can wait for more than this.
const MEMORY_KIB: u32 = TOTAL_KIB - (CACHE_BYTES / KIB) as u32;
static MEMORY: Semaphore = Semaphore::const_new(MEMORY_KIB as usize);
/// Canvases being drawn: this is processor time every bot shares.
static RENDERS: Semaphore = Semaphore::const_new(2);

#[derive(Debug, Error)]
pub enum CanvasError {
    #[error("the image could not be laid out: {0}")]
    Layout(#[from] resvg::usvg::Error),
    #[error("the image has no size")]
    NoSize,
    #[error("the image could not be saved: {0}")]
    Encode(String),
    #[error("drawing the image was interrupted")]
    Interrupted,
}

impl French for CanvasError {
    fn french(&self) -> String {
        match self {
            Self::Layout(error) => format!("l'image n'a pas pu être composée : {error}"),
            Self::NoSize => "l'image n'a pas de taille".to_owned(),
            Self::Encode(error) => format!("l'image n'a pas pu être enregistrée : {error}"),
            Self::Interrupted => "le dessin de l'image a été interrompu".to_owned(),
        }
    }
}

/// Why a picture is left out of a canvas, still drawn without it.
#[derive(Debug, Error)]
enum ImageError {
    #[error("its address must start with https://")]
    Address,
    #[error(transparent)]
    Refused(#[from] outbound::Refused),
    #[error("{0}")]
    Request(reqwest::Error),
    #[error("its server answered {0}")]
    Status(u16),
    #[error("it is too large")]
    TooLarge,
    #[error("it is not a PNG, JPEG, GIF or WebP image")]
    Format,
}

impl From<reqwest::Error> for ImageError {
    /// Without the address: it can hold what a member typed.
    fn from(error: reqwest::Error) -> Self {
        Self::Request(error.without_url())
    }
}

/// Memory set aside for the images of one message, given back when dropped.
#[derive(Debug)]
pub struct Reservation(SemaphorePermit<'static>);

impl Reservation {
    /// Waits until the canvases of a message, and the `images` of the Cloud
    /// it sends as they are, can be held in memory.
    ///
    /// It covers them all at once: a message that waited for more while holding
    /// some could wait for another that does the same.
    pub async fn new(calls: &[&CanvasCall], images: usize) -> Result<Self, CanvasError> {
        let canvases: usize = calls.iter().map(|call| most_bytes(&call.canvas)).sum();
        MEMORY
            .acquire_many(kib(canvases + images * MAX_FILE_BYTES))
            .await
            .map(Self)
            .map_err(|_| CanvasError::Interrupted)
    }

    /// Gives back what drawing took, once only `bytes` are left to hold.
    pub fn shrink_to(&mut self, bytes: usize) {
        let spare = self.0.num_permits().saturating_sub(kib(bytes) as usize);
        drop(self.0.split(spare));
    }
}

/// A message alone can always be sent, even one that could take it all.
fn kib(bytes: usize) -> u32 {
    u32::try_from(bytes.div_ceil(KIB)).map_or(MEMORY_KIB, |kib| kib.min(MEMORY_KIB))
}

/// The most that the images of a canvas and its own file can weigh.
fn most_bytes(canvas: &Canvas) -> usize {
    let images = canvas
        .elements
        .iter()
        .filter(|element| matches!(element.shape, Shape::Image { .. }))
        .count();
    images * MAX_IMAGE_BYTES + canvas.width as usize * canvas.height as usize * 4
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ImageFormat {
    Webp,
    Jpeg,
}

/// A canvas saved in the format that suits it.
#[derive(Debug)]
pub struct Drawn {
    pub bytes: Vec<u8>,
    pub format: ImageFormat,
}

/// Loads the images of a canvas and draws it. An image that cannot be loaded
/// is left out: a welcome matters more than its picture.
///
/// The caller holds a [`Reservation`] that covers the canvas.
pub async fn draw(
    pictures: &Pictures,
    bot_id: Uuid,
    call: &CanvasCall,
) -> Result<Drawn, CanvasError> {
    let canvas = call.resolve();
    let mut images = load_images(&pictures.web, &canvas).await;
    let cloud = pictures.load_cloud(bot_id, canvas.image_urls()).await;
    for url in canvas.image_urls() {
        let image = cloud_id(url).and_then(|id| cloud.get(&id));
        if let Some(CloudImage { bytes, .. }) = image
            && let Ok(image) = read_image(Arc::clone(bytes))
        {
            images.insert(url.to_owned(), image);
        }
    }
    let _render = RENDERS
        .acquire()
        .await
        .map_err(|_| CanvasError::Interrupted)?;
    tokio::task::spawn_blocking(move || {
        let pixmap = render(&canvas, &images)?;
        drop(images);
        encode(pixmap)
    })
    .await
    .map_err(|_| CanvasError::Interrupted)?
}

type Images = HashMap<String, ImageKind>;

async fn load_images(client: &reqwest::Client, canvas: &Canvas) -> Images {
    let mut loads = JoinSet::new();
    for (url, side) in image_sides(canvas) {
        let client = client.clone();
        let url = url.to_owned();
        loads.spawn(async move {
            let image = load_image(&client, &sized_avatar(url.trim(), side)).await;
            (url, image)
        });
    }
    let mut images = HashMap::new();
    while let Some(Ok((url, image))) = loads.join_next().await {
        match image {
            Ok(image) => {
                images.insert(url, image);
            }
            Err(error) => tracing::debug!(%error, "left an image out of a canvas"),
        }
    }
    images
}

/// The address of each image of the web, with the largest side it is shown at.
fn image_sides(canvas: &Canvas) -> HashMap<&str, u32> {
    let mut sides = HashMap::new();
    for element in &canvas.elements {
        if let Shape::Image { url, .. } = &element.shape
            && !url.trim().is_empty()
            && cloud_id(url).is_none()
        {
            let shown = element.width.get().max(element.height.get()) as u32;
            let side = sides.entry(url.as_str()).or_insert(shown);
            *side = shown.max(*side);
        }
    }
    sides
}

/// Discord serves avatars and icons in any size. A still PNG as large as it
/// is shown loads faster than the animated original.
fn sized_avatar(url: &str, side: u32) -> String {
    let (path, _) = url.split_once('?').unwrap_or((url, ""));
    let resizable = ["avatars/", "icons/", "banners/"]
        .iter()
        .any(|kind| path.starts_with(&format!("https://cdn.discordapp.com/{kind}")));
    if !resizable {
        return url.to_owned();
    }
    let still = path.strip_suffix(".gif").map(|name| format!("{name}.png"));
    let size = side.next_power_of_two().clamp(128, 1_024);
    format!("{}?size={size}", still.as_deref().unwrap_or(path))
}

async fn load_image(client: &reqwest::Client, url: &str) -> Result<ImageKind, ImageError> {
    let url = reqwest::Url::parse(url).map_err(|_| ImageError::Address)?;
    let host = url.host_str().filter(|_| url.scheme() == "https");
    outbound::check_host(host.ok_or(ImageError::Address)?)?;
    let mut response = client.get(url).timeout(IMAGE_TIMEOUT).send().await?;
    if !response.status().is_success() {
        return Err(ImageError::Status(response.status().as_u16()));
    }
    let announced = response
        .content_length()
        .and_then(|length| usize::try_from(length).ok())
        .unwrap_or(0);
    if announced > MAX_IMAGE_BYTES {
        return Err(ImageError::TooLarge);
    }
    let mut bytes = Vec::with_capacity(announced);
    while let Some(chunk) = response.chunk().await? {
        if bytes.len() + chunk.len() > MAX_IMAGE_BYTES {
            return Err(ImageError::TooLarge);
        }
        bytes.extend_from_slice(&chunk);
    }
    read_image(Arc::new(bytes))
}

/// Checks an image's size before anything decodes it.
fn read_image(bytes: Arc<Vec<u8>>) -> Result<ImageKind, ImageError> {
    use imagesize::ImageType;

    let size = imagesize::blob_size(bytes.as_slice()).map_err(|_| ImageError::Format)?;
    if size.width > MAX_IMAGE_SIDE
        || size.height > MAX_IMAGE_SIDE
        || size.width * size.height > MAX_IMAGE_PIXELS
    {
        return Err(ImageError::TooLarge);
    }
    let kind = match imagesize::image_type(bytes.as_slice()).map_err(|_| ImageError::Format)? {
        ImageType::Png => ImageKind::PNG,
        ImageType::Jpeg => ImageKind::JPEG,
        ImageType::Gif => ImageKind::GIF,
        ImageType::Webp => ImageKind::WEBP,
        _ => return Err(ImageError::Format),
    };
    Ok(kind(bytes))
}

fn render(canvas: &Canvas, images: &Images) -> Result<Pixmap, CanvasError> {
    let shown: Vec<Option<&ImageKind>> = canvas.image_urls().map(|url| images.get(url)).collect();
    let document = svg::canvas_svg(canvas, |index| {
        shown.get(index).is_some_and(Option::is_some)
    });
    let resolvers = Resolvers {
        // The document only names the images loaded above: never a file.
        image_href: ImageHrefResolver {
            resolve_data: Box::new(|_, _, _, _| None),
            resolve_string: Box::new(|href, _, _| shown.get(href.parse::<usize>().ok()?)?.cloned()),
        },
        font: &*fonts::RESOLVER,
    };
    let tree = Tree::from_str(&document, &Options::default(), &resolvers)?;
    let mut pixmap = Pixmap::new(canvas.width, canvas.height).ok_or(CanvasError::NoSize)?;
    resvg::render(&tree, Transform::identity(), &mut pixmap.as_mut());
    Ok(pixmap)
}

/// Lossless WebP is lighter than PNG and many times faster to make. An image
/// too heavy that way, such as a large photo, becomes a JPEG if nothing shows
/// through it.
fn encode(pixmap: Pixmap) -> Result<Drawn, CanvasError> {
    encode_within(pixmap, MAX_LOSSLESS_BYTES)
}

fn encode_within(pixmap: Pixmap, max_lossless: usize) -> Result<Drawn, CanvasError> {
    let failed = |error: &dyn std::error::Error| CanvasError::Encode(error.to_string());
    let (width, height) = (pixmap.width(), pixmap.height());
    let is_opaque = pixmap.pixels().iter().all(|pixel| pixel.alpha() == 255);
    let pixels = pixmap.take_demultiplied();
    let mut bytes = Vec::new();
    image_webp::WebPEncoder::new(&mut bytes)
        .encode(&pixels, width, height, image_webp::ColorType::Rgba8)
        .map_err(|error| failed(&error))?;
    if !is_opaque || bytes.len() <= max_lossless {
        return Ok(Drawn {
            bytes,
            format: ImageFormat::Webp,
        });
    }
    let side = |side: u32| u16::try_from(side).map_err(|error| failed(&error));
    bytes.clear();
    jpeg_encoder::Encoder::new(&mut bytes, JPEG_QUALITY)
        .encode(
            &pixels,
            side(width)?,
            side(height)?,
            jpeg_encoder::ColorType::Rgba,
        )
        .map_err(|error| failed(&error))?;
    bytes.shrink_to_fit();
    Ok(Drawn {
        bytes,
        format: ImageFormat::Jpeg,
    })
}

#[cfg(test)]
mod tests {
    use resvg::tiny_skia::Color;

    use super::*;

    fn canvas(elements: serde_json::Value) -> Canvas {
        serde_json::from_value(serde_json::json!({
            "id": "a",
            "name": "A",
            "width": 400,
            "height": 200,
            "background": { "type": "solid", "color": "#102030" },
            "elements": elements,
        }))
        .expect("valid canvas")
    }

    fn drawn(elements: serde_json::Value) -> Pixmap {
        render(&canvas(elements), &Images::new()).expect("drawn canvas")
    }

    fn color(pixmap: &Pixmap, x: u32, y: u32) -> [u8; 3] {
        let pixel = pixmap.pixel(x, y).expect("inside the canvas").demultiply();
        [pixel.red(), pixel.green(), pixel.blue()]
    }

    fn red_square() -> ImageKind {
        let mut pixmap = Pixmap::new(8, 8).expect("a size");
        pixmap.fill(Color::from_rgba8(255, 0, 0, 255));
        read_image(Arc::new(pixmap.encode_png().expect("a PNG image"))).expect("a valid image")
    }

    const BACKGROUND: [u8; 3] = [0x10, 0x20, 0x30];

    #[test]
    fn draws_texts_in_their_frame() {
        let pixmap = drawn(serde_json::json!([{
            "x": 0, "y": 0, "width": 400, "height": 100,
            "fill": { "type": "solid", "color": "#FFFFFF" },
            "shape": { "type": "text", "text": "███", "size": 60, "font": "jetbrains_mono", "vertical_align": "center" }
        }]));
        assert_eq!((pixmap.width(), pixmap.height()), (400, 200));
        assert_eq!(color(&pixmap, 390, 190), BACKGROUND);
        assert!((0..400).any(|x| color(&pixmap, x, 50) == [255, 255, 255]));
    }

    #[test]
    fn draws_shapes_with_their_border_inside() {
        let pixmap = drawn(serde_json::json!([
            {
                "x": 0, "y": 0, "width": 100, "height": 100,
                "fill": { "type": "solid", "color": "#00FF00" },
                "stroke": { "color": "#0000FF", "width": 10 },
                "shape": { "type": "rectangle" }
            },
            {
                "x": 200, "y": 0, "width": 200, "height": 200,
                "fill": { "type": "solid", "color": "#FF0000" },
                "shape": { "type": "arc", "start": 0, "sweep": 90, "thickness": 20 }
            },
            {
                "x": 0, "y": 150, "width": 100, "height": 50,
                "fill": { "type": "linear", "from": "#000000", "to": "#FFFFFF" },
                "shape": { "type": "path", "points": [[0, 0], [1000, 0], [1000, 1000], [0, 1000]], "closed": true }
            }
        ]));
        assert_eq!(color(&pixmap, 5, 50), [0, 0, 255]);
        assert_eq!(color(&pixmap, 50, 50), [0, 255, 0]);
        assert_eq!(color(&pixmap, 101, 50), BACKGROUND);
        assert_eq!(color(&pixmap, 365, 35), [255, 0, 0]);
        assert_eq!(color(&pixmap, 300, 100), BACKGROUND);
        assert_eq!(color(&pixmap, 235, 35), BACKGROUND);
        assert!(color(&pixmap, 2, 175)[0] < 20 && color(&pixmap, 97, 175)[0] > 235);
    }

    #[test]
    fn draws_turned_faded_and_shadowed_shapes() {
        let pixmap = drawn(serde_json::json!([
            {
                "x": 0, "y": 90, "width": 200, "height": 20, "rotation": 90,
                "fill": { "type": "solid", "color": "#FFFFFF" },
                "shape": { "type": "rectangle" }
            },
            {
                "x": 200, "y": 0, "width": 50, "height": 50, "opacity": 0,
                "fill": { "type": "solid", "color": "#FFFFFF" },
                "shape": { "type": "ellipse" }
            },
            {
                "x": 250, "y": 50, "width": 50, "height": 50,
                "fill": { "type": "solid", "color": "#FFFFFF80" },
                "shadow": { "color": "#FF0000", "x": 60 },
                "shape": { "type": "rectangle" }
            }
        ]));
        assert_eq!(color(&pixmap, 100, 10), [255, 255, 255]);
        assert_eq!(color(&pixmap, 10, 100), BACKGROUND);
        assert_eq!(color(&pixmap, 225, 25), BACKGROUND);
        let faded = color(&pixmap, 275, 75);
        assert!(faded[0] > 0x80 && faded[0] < 0xA0, "{faded:?}");
        let shadow = color(&pixmap, 330, 75);
        assert!(shadow[0] > 0x80 && shadow[2] < 0x30, "{shadow:?}");
    }

    #[test]
    fn cuts_images_in_their_shape() {
        let canvas = canvas(serde_json::json!([{
            "x": 100, "y": 0, "width": 200, "height": 200,
            "shape": { "type": "image", "url": "https://example.com/a.png", "mask": "ellipse" }
        }]));
        let images = HashMap::from([("https://example.com/a.png".to_owned(), red_square())]);
        let pixmap = render(&canvas, &images).expect("drawn canvas");
        assert_eq!(color(&pixmap, 200, 100), [255, 0, 0]);
        assert_eq!(color(&pixmap, 103, 3), BACKGROUND);

        let without = render(&canvas, &Images::new()).expect("drawn canvas");
        assert_eq!(color(&without, 200, 100), [0x4e, 0x50, 0x58]);
    }

    fn saved(canvas: &Canvas, max_lossless: usize) -> (ImageFormat, imagesize::ImageType) {
        let pixmap = render(canvas, &Images::new()).expect("drawn canvas");
        let drawn = encode_within(pixmap, max_lossless).expect("an image");
        let size = imagesize::blob_size(&drawn.bytes).expect("a size");
        assert_eq!((size.width, size.height), (400, 200));
        (
            drawn.format,
            imagesize::image_type(&drawn.bytes).expect("a format"),
        )
    }

    #[test]
    fn saves_in_webp_unless_too_heavy() {
        use imagesize::ImageType;

        let canvas = canvas(serde_json::json!([]));
        assert_eq!(
            saved(&canvas, MAX_LOSSLESS_BYTES),
            (ImageFormat::Webp, ImageType::Webp)
        );
        assert_eq!(saved(&canvas, 1), (ImageFormat::Jpeg, ImageType::Jpeg));
    }

    #[test]
    fn never_loses_transparency() {
        let mut canvas = canvas(serde_json::json!([]));
        canvas.background = None;
        let pixmap = render(&canvas, &Images::new()).expect("drawn canvas");
        assert_eq!(pixmap.pixel(5, 5).expect("a pixel").alpha(), 0);
        assert_eq!(saved(&canvas, 1).0, ImageFormat::Webp);
    }

    #[test]
    fn counts_what_a_canvas_can_weigh() {
        let picture = serde_json::json!({
            "x": 0, "y": 0, "width": 10, "height": 10,
            "shape": { "type": "image", "url": "{avatar}" }
        });
        let canvas = canvas(serde_json::json!([picture, picture]));
        assert_eq!(most_bytes(&canvas), 2 * MAX_IMAGE_BYTES + 400 * 200 * 4);
        assert_eq!(kib(1), 1);
        assert_eq!(kib(usize::MAX), MEMORY_KIB);
    }

    #[tokio::test]
    async fn holds_memory_until_the_files_are_sent() {
        let call = CanvasCall {
            canvas: Arc::new(canvas(serde_json::json!([]))),
            args: std::collections::BTreeMap::new(),
            media: Arc::default(),
        };
        let image = Reservation::new(&[], 1).await.expect("memory");
        assert_eq!(image.0.num_permits(), MAX_FILE_BYTES / KIB);
        let mut reservation = Reservation::new(&[&call, &call], 0).await.expect("memory");
        assert_eq!(reservation.0.num_permits(), 625);
        reservation.shrink_to(10 * KIB);
        assert_eq!(reservation.0.num_permits(), 10);
        reservation.shrink_to(20 * KIB);
        assert_eq!(reservation.0.num_permits(), 10);
    }

    #[test]
    fn shows_names_that_look_like_markup_as_text() {
        drawn(serde_json::json!([{
            "x": 0, "y": 0, "width": 400, "height": 200,
            "fill": { "type": "solid", "color": "#FFFFFF" },
            "shape": { "type": "text", "text": "</text><image href=\"0\"/>&\u{1}", "size": 30 }
        }]));
    }

    #[test]
    fn refuses_files_that_are_not_images() {
        assert!(matches!(
            read_image(Arc::new(
                b"<svg xmlns='http://www.w3.org/2000/svg'/>".to_vec()
            )),
            Err(ImageError::Format)
        ));
    }

    #[test]
    fn asks_discord_for_a_still_avatar_of_the_right_size() {
        assert_eq!(
            sized_avatar(
                "https://cdn.discordapp.com/avatars/1/a_b.gif?size=1024",
                180
            ),
            "https://cdn.discordapp.com/avatars/1/a_b.png?size=256"
        );
        assert_eq!(
            sized_avatar("https://cdn.discordapp.com/embed/avatars/1.png", 180),
            "https://cdn.discordapp.com/embed/avatars/1.png"
        );
        assert_eq!(
            sized_avatar("https://example.com/a.gif?x=1", 180),
            "https://example.com/a.gif?x=1"
        );
    }

    #[tokio::test]
    async fn leaves_out_images_of_private_addresses() {
        let _ = rustls::crypto::ring::default_provider().install_default();
        let client = outbound::client().expect("client");
        for url in [
            "https://127.0.0.1/a.png",
            "http://example.com/a.png",
            "file:///etc/passwd",
            "",
        ] {
            assert!(load_image(&client, url).await.is_err(), "{url}");
        }
    }
}
