//! Checks an uploaded file, whatever its sender said of it, and rewrites it
//! with nothing but its picture: no EXIF (which can tell where a photo was
//! taken), no comment, no thumbnail and nothing after its end.
//!
//! The pixels are not decoded. The file is walked block by block and only the
//! blocks needed to draw it are copied.

use disblock_program::French;
use thiserror::Error;

/// Browsers reduce images to this before they upload them.
pub const MAX_SIDE: u32 = 2_048;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Error)]
pub enum InspectError {
    #[error("this file is not a WebP, PNG or JPEG image")]
    Format,
    #[error("this image is damaged")]
    Damaged,
    #[error("animated images are not supported")]
    Animated,
    #[error("this image is larger than {MAX_SIDE} × {MAX_SIDE} pixels")]
    TooLarge,
}

impl French for InspectError {
    fn french(&self) -> String {
        match self {
            Self::Format => "ce fichier n'est pas une image WebP, PNG ou JPEG".to_owned(),
            Self::Damaged => "cette image est abîmée".to_owned(),
            Self::Animated => "les images animées ne sont pas acceptées".to_owned(),
            Self::TooLarge => {
                format!("cette image dépasse {MAX_SIDE} × {MAX_SIDE} pixels")
            }
        }
    }
}

/// An image that can be stored.
#[derive(Debug, PartialEq, Eq)]
pub struct Image {
    pub content_type: &'static str,
    pub width: u32,
    pub height: u32,
    pub bytes: Vec<u8>,
}

pub fn inspect(file: &[u8]) -> Result<Image, InspectError> {
    let image = if file.starts_with(PNG_SIGNATURE) {
        png(file)
    } else if file.starts_with(&[0xFF, 0xD8, 0xFF]) {
        jpeg(file)
    } else if file.starts_with(b"RIFF") && file.get(8..12) == Some(b"WEBP") {
        webp(file)
    } else {
        return Err(InspectError::Format);
    }?;
    if image.width == 0 || image.height == 0 {
        return Err(InspectError::Damaged);
    }
    if image.width > MAX_SIDE || image.height > MAX_SIDE {
        return Err(InspectError::TooLarge);
    }
    Ok(image)
}

/// `length` bytes from `at`, if the file has them.
fn slice(file: &[u8], at: usize, length: usize) -> Result<&[u8], InspectError> {
    at.checked_add(length)
        .and_then(|end| file.get(at..end))
        .ok_or(InspectError::Damaged)
}

fn array<const N: usize>(file: &[u8], at: usize) -> Result<[u8; N], InspectError> {
    slice(file, at, N)?
        .try_into()
        .map_err(|_| InspectError::Damaged)
}

const PNG_SIGNATURE: &[u8] = b"\x89PNG\r\n\x1a\n";

fn png(file: &[u8]) -> Result<Image, InspectError> {
    let mut bytes = PNG_SIGNATURE.to_vec();
    let mut size = None;
    let mut at = PNG_SIGNATURE.len();
    loop {
        let length = u32::from_be_bytes(array(file, at)?) as usize;
        let kind: [u8; 4] = array(file, at + 4)?;
        // The length, the kind and the checksum around the data.
        let chunk = slice(
            file,
            at,
            length.checked_add(12).ok_or(InspectError::Damaged)?,
        )?;
        match &kind {
            b"IHDR" if size.is_none() => {
                size = Some((
                    u32::from_be_bytes(array(chunk, 8)?),
                    u32::from_be_bytes(array(chunk, 12)?),
                ));
            }
            _ if size.is_none() => return Err(InspectError::Damaged),
            b"IHDR" => return Err(InspectError::Damaged),
            b"acTL" => return Err(InspectError::Animated),
            _ => {}
        }
        if matches!(
            &kind,
            b"IHDR" | b"PLTE" | b"IDAT" | b"IEND" | b"tRNS" | b"gAMA" | b"cHRM" | b"sRGB" | b"sBIT"
        ) {
            bytes.extend_from_slice(chunk);
        }
        at += chunk.len();
        if &kind == b"IEND" {
            break;
        }
    }
    let (width, height) = size.ok_or(InspectError::Damaged)?;
    Ok(Image {
        content_type: "image/png",
        width,
        height,
        bytes,
    })
}

fn jpeg(file: &[u8]) -> Result<Image, InspectError> {
    let mut bytes = vec![0xFF, 0xD8];
    let mut size = None;
    let mut at = 2;
    loop {
        if array::<1>(file, at)? != [0xFF] {
            return Err(InspectError::Damaged);
        }
        // A marker can be preceded by any number of 0xFF.
        while array::<1>(file, at + 1)? == [0xFF] {
            at += 1;
        }
        let [marker] = array(file, at + 1)?;
        if marker == 0xD9 {
            bytes.extend_from_slice(&[0xFF, 0xD9]);
            break;
        }
        let length = usize::from(u16::from_be_bytes(array(file, at + 2)?));
        if length < 2 {
            return Err(InspectError::Damaged);
        }
        let segment = slice(file, at, length + 2)?;
        match marker {
            // The size, in the frame header. C4, C8 and CC are other tables.
            0xC0..=0xCF if !matches!(marker, 0xC4 | 0xC8 | 0xCC) => {
                let frame = (
                    u32::from(u16::from_be_bytes(array(segment, 7)?)),
                    u32::from(u16::from_be_bytes(array(segment, 5)?)),
                );
                if size.replace(frame).is_some() {
                    return Err(InspectError::Damaged);
                }
                bytes.extend_from_slice(segment);
            }
            0xC4 | 0xCC | 0xDA | 0xDB | 0xDD => bytes.extend_from_slice(segment),
            // How the colours are coded, without which some look inverted.
            0xEE if segment.get(4..9) == Some(b"Adobe") && length == 14 => {
                bytes.extend_from_slice(segment);
            }
            0xE0..=0xEF | 0xFE => {}
            _ => return Err(InspectError::Damaged),
        }
        at += segment.len();
        if marker == 0xDA {
            let data = entropy_coded_length(&file[at..])?;
            bytes.extend_from_slice(slice(file, at, data)?);
            at += data;
        }
    }
    let (width, height) = size.ok_or(InspectError::Damaged)?;
    Ok(Image {
        content_type: "image/jpeg",
        width,
        height,
        bytes,
    })
}

/// The length of the coded picture that follows a scan header: up to the next
/// marker that is not part of it.
fn entropy_coded_length(data: &[u8]) -> Result<usize, InspectError> {
    data.windows(2)
        .position(|pair| pair[0] == 0xFF && !matches!(pair[1], 0x00 | 0xD0..=0xD7 | 0xFF))
        .ok_or(InspectError::Damaged)
}

fn webp(file: &[u8]) -> Result<Image, InspectError> {
    let end = u32::from_le_bytes(array(file, 4)?) as usize;
    let file = slice(file, 0, end.checked_add(8).ok_or(InspectError::Damaged)?)?;
    let mut alpha = None;
    let mut picture = None;
    let mut at = 12;
    while at < file.len() {
        let kind: [u8; 4] = array(file, at)?;
        let length = u32::from_le_bytes(array(file, at + 4)?) as usize;
        let data = slice(file, at + 8, length)?;
        match &kind {
            b"ANIM" | b"ANMF" => return Err(InspectError::Animated),
            b"ALPH" if alpha.is_none() && picture.is_none() => alpha = Some(data),
            b"VP8 " | b"VP8L" if picture.is_none() => picture = Some((kind, data)),
            b"ALPH" | b"VP8 " | b"VP8L" => return Err(InspectError::Damaged),
            _ => {}
        }
        // Chunks are padded to an even length.
        at += 8 + length + length % 2;
    }
    let (kind, data) = picture.ok_or(InspectError::Damaged)?;
    let (width, height) = if &kind == b"VP8L" {
        lossless_size(data)?
    } else {
        lossy_size(data)?
    };

    let mut chunks = Vec::with_capacity(data.len() + alpha.map_or(0, <[u8]>::len) + 64);
    if let Some(alpha) = alpha.filter(|_| &kind == b"VP8 ") {
        const HAS_ALPHA: u8 = 0x10;
        let mut header = vec![HAS_ALPHA, 0, 0, 0];
        for side in [width, height] {
            let [low, middle, high, _] = side.saturating_sub(1).to_le_bytes();
            header.extend_from_slice(&[low, middle, high]);
        }
        push_chunk(&mut chunks, b"VP8X", &header)?;
        push_chunk(&mut chunks, b"ALPH", alpha)?;
    }
    push_chunk(&mut chunks, &kind, data)?;
    let mut bytes = b"RIFF".to_vec();
    bytes.extend_from_slice(&riff_length(chunks.len() + 4)?);
    bytes.extend_from_slice(b"WEBP");
    bytes.append(&mut chunks);
    Ok(Image {
        content_type: "image/webp",
        width,
        height,
        bytes,
    })
}

fn push_chunk(bytes: &mut Vec<u8>, kind: &[u8; 4], data: &[u8]) -> Result<(), InspectError> {
    bytes.extend_from_slice(kind);
    bytes.extend_from_slice(&riff_length(data.len())?);
    bytes.extend_from_slice(data);
    if !data.len().is_multiple_of(2) {
        bytes.push(0);
    }
    Ok(())
}

fn riff_length(length: usize) -> Result<[u8; 4], InspectError> {
    u32::try_from(length)
        .map(u32::to_le_bytes)
        .map_err(|_| InspectError::TooLarge)
}

/// The size in the first frame of a VP8 picture.
fn lossy_size(data: &[u8]) -> Result<(u32, u32), InspectError> {
    if slice(data, 3, 3)? != [0x9D, 0x01, 0x2A] {
        return Err(InspectError::Damaged);
    }
    // The two high bits are a scale hint.
    let side = |at| Ok(u32::from(u16::from_le_bytes(array(data, at)?) & 0x3FFF));
    Ok((side(6)?, side(8)?))
}

/// The size in the header of a lossless picture, on 14 bits each.
fn lossless_size(data: &[u8]) -> Result<(u32, u32), InspectError> {
    if array(data, 0)? != [0x2F] {
        return Err(InspectError::Damaged);
    }
    let bits = u32::from_le_bytes(array(data, 1)?);
    Ok(((bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1))
}

#[cfg(test)]
mod tests {
    use super::*;

    const SECRET: &[u8] = b"GPS 48.8584 N 2.2945 E";

    fn pixels(width: u32, height: u32) -> Vec<u8> {
        (0..width * height)
            .flat_map(|at| [(at % 251) as u8, (at % 83) as u8, 120, 255])
            .collect()
    }

    fn lossless(width: u32, height: u32) -> Vec<u8> {
        let mut bytes = Vec::new();
        image_webp::WebPEncoder::new(&mut bytes)
            .encode(
                &pixels(width, height),
                width,
                height,
                image_webp::ColorType::Rgba8,
            )
            .expect("a WebP image");
        bytes
    }

    fn encoded_jpeg(width: u16, height: u16) -> Vec<u8> {
        let mut bytes = Vec::new();
        jpeg_encoder::Encoder::new(&mut bytes, 90)
            .encode(
                &pixels(width.into(), height.into()),
                width,
                height,
                jpeg_encoder::ColorType::Rgba,
            )
            .expect("a JPEG image");
        bytes
    }

    fn encoded_png(width: u32, height: u32) -> Vec<u8> {
        let mut pixmap = resvg::tiny_skia::Pixmap::new(width, height).expect("a size");
        pixmap.fill(resvg::tiny_skia::Color::from_rgba8(9, 80, 200, 255));
        pixmap.encode_png().expect("a PNG image")
    }

    fn holds(bytes: &[u8], text: &[u8]) -> bool {
        bytes.windows(text.len()).any(|window| window == text)
    }

    fn decoded(bytes: &[u8]) -> Vec<u8> {
        let mut decoder =
            image_webp::WebPDecoder::new(std::io::Cursor::new(bytes)).expect("a WebP image");
        let mut pixels = vec![0; decoder.output_buffer_size().expect("a size")];
        decoder.read_image(&mut pixels).expect("pixels");
        pixels
    }

    #[test]
    fn keeps_clean_images_as_they_are() {
        for (file, content_type) in [
            (lossless(40, 30), "image/webp"),
            (encoded_png(40, 30), "image/png"),
        ] {
            let image = inspect(&file).expect("a valid image");
            assert_eq!(image.content_type, content_type);
            assert_eq!((image.width, image.height), (40, 30));
            assert_eq!(image.bytes, file);
        }
        let image = inspect(&encoded_jpeg(40, 30)).expect("a valid image");
        assert_eq!((image.width, image.height), (40, 30));
        let size = imagesize::blob_size(&image.bytes).expect("a JPEG image");
        assert_eq!((size.width, size.height), (40, 30));
        // What is clean is not changed again: its digest is stable.
        assert_eq!(inspect(&image.bytes).expect("a valid image"), image);
    }

    #[test]
    fn removes_metadata_and_what_follows_the_image() {
        let clean = encoded_jpeg(20, 10);
        let mut jpeg = clean[..2].to_vec();
        for marker in [0xE1, 0xE2, 0xFE] {
            jpeg.extend_from_slice(&[0xFF, marker, 0, SECRET.len() as u8 + 2]);
            jpeg.extend_from_slice(SECRET);
        }
        jpeg.extend_from_slice(&clean[2..]);
        jpeg.extend_from_slice(SECRET);
        assert_eq!(inspect(&jpeg), inspect(&clean));

        let clean = encoded_png(20, 10);
        let mut png = clean[..33].to_vec();
        for kind in [b"eXIf", b"tEXt", b"iTXt"] {
            png.extend_from_slice(&(SECRET.len() as u32).to_be_bytes());
            png.extend_from_slice(kind);
            png.extend_from_slice(SECRET);
            png.extend_from_slice(&[0; 4]);
        }
        png.extend_from_slice(&clean[33..]);
        png.extend_from_slice(SECRET);
        assert_eq!(inspect(&png).expect("a valid image").bytes, clean);

        let clean = lossless(20, 10);
        let mut chunks = Vec::new();
        push_chunk(&mut chunks, b"VP8X", &[0x0C, 0, 0, 0, 19, 0, 0, 9, 0, 0]).expect("a chunk");
        chunks.extend_from_slice(&clean[12..]);
        push_chunk(&mut chunks, b"EXIF", SECRET).expect("a chunk");
        push_chunk(&mut chunks, b"XMP ", SECRET).expect("a chunk");
        let mut webp = b"RIFF".to_vec();
        webp.extend_from_slice(&riff_length(chunks.len() + 4).expect("a length"));
        webp.extend_from_slice(b"WEBP");
        webp.extend_from_slice(&chunks);
        webp.extend_from_slice(SECRET);
        assert!(holds(&webp, SECRET));
        let image = inspect(&webp).expect("a valid image");
        assert_eq!(image.bytes, clean);
        assert_eq!(decoded(&image.bytes), decoded(&clean));
    }

    #[test]
    fn keeps_the_transparency_of_a_lossy_image() {
        // A VP8 frame header is all the walk reads of the picture.
        let mut frame = vec![0x10, 0, 0, 0x9D, 0x01, 0x2A];
        frame.extend_from_slice(&300_u16.to_le_bytes());
        frame.extend_from_slice(&200_u16.to_le_bytes());
        let mut chunks = Vec::new();
        // The size announced for the whole image is not the one trusted.
        push_chunk(&mut chunks, b"VP8X", &[0x18, 0, 0, 0, 1, 0, 0, 1, 0, 0]).expect("a chunk");
        push_chunk(&mut chunks, b"ALPH", &[0, 1, 2]).expect("a chunk");
        push_chunk(&mut chunks, b"VP8 ", &frame).expect("a chunk");
        let mut webp = b"RIFF".to_vec();
        webp.extend_from_slice(&riff_length(chunks.len() + 4).expect("a length"));
        webp.extend_from_slice(b"WEBP");
        webp.extend_from_slice(&chunks);
        let image = inspect(&webp).expect("a valid image");
        assert_eq!((image.width, image.height), (300, 200));
        let size = imagesize::blob_size(&image.bytes).expect("a WebP image");
        assert_eq!((size.width, size.height), (300, 200));
        assert!(holds(&image.bytes, b"ALPH"));
    }

    #[test]
    fn refuses_what_is_not_a_still_image() {
        for file in [
            b"<svg xmlns='http://www.w3.org/2000/svg'/>".as_slice(),
            b"<?xml version='1.0'?><svg/>",
            b"GIF89a\x01\x00\x01\x00",
            b"<html>",
            b"",
        ] {
            assert_eq!(inspect(file), Err(InspectError::Format));
        }
        let mut animated = encoded_png(4, 4);
        animated.splice(33..33, [&[0, 0, 0, 0][..], b"acTL", &[0; 4]].concat());
        assert_eq!(inspect(&animated), Err(InspectError::Animated));
        assert_eq!(
            inspect(&lossless(MAX_SIDE + 1, 1)),
            Err(InspectError::TooLarge)
        );
    }

    #[test]
    fn refuses_files_cut_anywhere() {
        for file in [lossless(9, 9), encoded_png(9, 9), encoded_jpeg(9, 9)] {
            for end in 0..file.len() {
                assert!(inspect(&file[..end]).is_err(), "cut at {end}");
            }
        }
    }
}
