//! Text written in the digits of a base, and numbers moved from one base to another.
//!
//! The editor's simulator does the same in `web/src/blocks/encoding.ts`: both are tested with
//! `fixtures/text_conversions.json`.

use super::RunError;
use super::text::truncate_chars;
use crate::model::TextBase;

/// What one block encodes, so that it stays quick in every base.
const MAX_ENCODED_LEN: usize = 4096;
/// As many characters of four bytes, in base 58.
const MAX_BASE58_LEN: usize = 6 * MAX_ENCODED_LEN;

const BASE32: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const BASE58: &[u8] = b"123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE64: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const BASE64_URL: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const DIGITS: &[u8] = b"0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

pub(super) fn encode_text(base: TextBase, value: &str) -> String {
    let text = truncate_chars(value, MAX_ENCODED_LEN);
    let bytes = text.as_bytes();
    match base {
        TextBase::Base2 => join_bytes(bytes, |byte| format!("{byte:08b}"), " "),
        TextBase::Base8 => join_bytes(bytes, |byte| format!("{byte:03o}"), " "),
        TextBase::Base10 => join_bytes(bytes, |byte| byte.to_string(), " "),
        TextBase::Base16 => join_bytes(bytes, |byte| format!("{byte:02X}"), ""),
        TextBase::Base32 => encode_bits(bytes, BASE32, 5, 8),
        TextBase::Base58 => encode_base58(bytes),
        TextBase::Base64 => encode_bits(bytes, BASE64, 6, 4),
        TextBase::Base64Url => encode_bits(bytes, BASE64_URL, 6, 1),
    }
}

pub(super) fn decode_text(base: TextBase, value: &str) -> Result<String, RunError> {
    let bytes = match base {
        TextBase::Base2 => decode_bytes(value, 2, Some(8)),
        TextBase::Base8 => decode_bytes(value, 8, Some(3)),
        TextBase::Base10 => decode_bytes(value, 10, None),
        TextBase::Base16 => decode_bytes(value, 16, Some(2)),
        TextBase::Base32 => decode_bits(&value.to_ascii_uppercase(), BASE32, 5),
        TextBase::Base58 => decode_base58(&truncate_chars(value, MAX_BASE58_LEN)),
        // Both alphabets are read: what was written with one is often given to the other.
        TextBase::Base64 | TextBase::Base64Url => {
            decode_bits(&value.replace('-', "+").replace('_', "/"), BASE64, 6)
        }
    };
    bytes
        .and_then(|bytes| String::from_utf8(bytes).ok())
        .ok_or(RunError::InvalidEncoding)
}

fn join_bytes(bytes: &[u8], write: impl Fn(&u8) -> String, separator: &str) -> String {
    bytes.iter().map(write).collect::<Vec<_>>().join(separator)
}

/// Reads bytes separated by spaces, or stuck together when each one has `width` digits.
fn decode_bytes(value: &str, radix: u32, width: Option<usize>) -> Option<Vec<u8>> {
    let mut bytes = Vec::new();
    for word in value.split_whitespace() {
        if !word.chars().all(|digit| digit.is_digit(radix)) {
            return None;
        }
        match width {
            Some(width) if word.len() > width => {
                if word.len() % width != 0 {
                    return None;
                }
                for start in (0..word.len()).step_by(width) {
                    bytes.push(u8::from_str_radix(&word[start..start + width], radix).ok()?);
                }
            }
            _ => bytes.push(u8::from_str_radix(word, radix).ok()?),
        }
    }
    Some(bytes)
}

/// Writes `bits` bits per character, completed with `=` up to a multiple of `group`.
fn encode_bits(bytes: &[u8], alphabet: &[u8], bits: u32, group: usize) -> String {
    let mut out = String::new();
    let mut length = 0_usize;
    let mut buffer = 0_u32;
    let mut held = 0;
    let mask = (1_u32 << bits) - 1;
    let mut push = |value: u32| {
        out.push(char::from(alphabet[(value & mask) as usize]));
        length += 1;
    };
    for byte in bytes {
        buffer = (buffer << 8) | u32::from(*byte);
        held += 8;
        while held >= bits {
            held -= bits;
            push(buffer >> held);
        }
        buffer &= (1 << held) - 1;
    }
    if held > 0 {
        push(buffer << (bits - held));
    }
    let padding = length.next_multiple_of(group) - length;
    out.extend(std::iter::repeat_n('=', padding));
    out
}

fn decode_bits(value: &str, alphabet: &[u8], bits: u32) -> Option<Vec<u8>> {
    let mut bytes = Vec::with_capacity(value.len());
    let mut buffer = 0_u32;
    let mut held = 0;
    for byte in value
        .trim_end()
        .trim_end_matches('=')
        .bytes()
        .filter(|byte| !byte.is_ascii_whitespace())
    {
        let digit = alphabet.iter().position(|&letter| letter == byte)?;
        buffer = (buffer << bits) | u32::try_from(digit).ok()?;
        held += bits;
        if held >= 8 {
            held -= 8;
            bytes.push(u8::try_from((buffer >> held) & 0xff).ok()?);
        }
        buffer &= (1 << held) - 1;
    }
    // What is left only completed the last byte.
    (held < bits && buffer == 0).then_some(bytes)
}

/// Five digits of base 58 at a time: the length of the work grows with its square.
const BASE58_CHUNK: u64 = 58_u64.pow(5);

fn encode_base58(bytes: &[u8]) -> String {
    let zeros = bytes.iter().take_while(|&&byte| byte == 0).count();
    let mut chunks: Vec<u64> = Vec::new();
    for read in bytes[zeros..].chunks(4) {
        let mut carry = read
            .iter()
            .fold(0, |value, byte| (value << 8) | u64::from(*byte));
        for chunk in &mut chunks {
            carry += *chunk << (8 * read.len());
            *chunk = carry % BASE58_CHUNK;
            carry /= BASE58_CHUNK;
        }
        while carry > 0 {
            chunks.push(carry % BASE58_CHUNK);
            carry /= BASE58_CHUNK;
        }
    }
    let mut digits: Vec<u8> = Vec::with_capacity(chunks.len() * 5 + zeros);
    for mut chunk in chunks {
        for _ in 0..5 {
            digits.push(BASE58[(chunk % 58) as usize]);
            chunk /= 58;
        }
    }
    while digits.last() == Some(&BASE58[0]) {
        digits.pop();
    }
    digits.extend(std::iter::repeat_n(BASE58[0], zeros));
    digits.into_iter().rev().map(char::from).collect()
}

fn decode_base58(value: &str) -> Option<Vec<u8>> {
    let digits = value
        .bytes()
        .filter(|byte| !byte.is_ascii_whitespace())
        .map(|byte| BASE58.iter().position(|&letter| letter == byte))
        .collect::<Option<Vec<_>>>()?;
    let zeros = digits.iter().take_while(|&&digit| digit == 0).count();
    let mut chunks: Vec<u32> = Vec::new();
    for read in digits[zeros..].chunks(5) {
        let (mut carry, scale) = read.iter().fold((0, 1), |(value, scale), &digit| {
            (value * 58 + digit as u64, scale * 58)
        });
        for chunk in &mut chunks {
            carry += u64::from(*chunk) * scale;
            *chunk = (carry & 0xffff_ffff) as u32;
            carry >>= 32;
        }
        if carry > 0 {
            chunks.push(carry as u32);
        }
    }
    let mut bytes: Vec<u8> = chunks
        .into_iter()
        .flat_map(|chunk| chunk.to_le_bytes())
        .collect();
    while bytes.last() == Some(&0) {
        bytes.pop();
    }
    bytes.extend(std::iter::repeat_n(0, zeros));
    bytes.reverse();
    Some(bytes)
}

/// Writes a whole number in another base, from 2 to 36.
pub(super) fn convert_base(value: &str, from: i64, to: i64) -> Result<String, RunError> {
    let base = |base: i64| {
        u32::try_from(base)
            .ok()
            .filter(|base| (2..=36).contains(base))
            .ok_or(RunError::InvalidNumberBase)
    };
    let (from, to) = (base(from)?, u128::from(base(to)?));
    let invalid = || RunError::NotANumber(truncate_chars(value, 100));
    let text = value.trim();
    let (negative, digits) = match text.strip_prefix('-') {
        Some(digits) => (true, digits),
        None => (false, text),
    };
    let prefix = match from {
        2 => ["0b", "0B"],
        8 => ["0o", "0O"],
        16 => ["0x", "0X"],
        _ => ["", ""],
    };
    let digits = prefix
        .iter()
        .find_map(|prefix| digits.strip_prefix(prefix))
        .unwrap_or(digits);
    if digits.is_empty() {
        return Err(invalid());
    }
    let mut number = 0_u128;
    for digit in digits.chars() {
        let digit = digit.to_digit(from).ok_or_else(invalid)?;
        number = number
            .checked_mul(u128::from(from))
            .and_then(|number| number.checked_add(u128::from(digit)))
            .ok_or(RunError::Overflow)?;
    }
    if number == 0 {
        return Ok("0".to_owned());
    }
    let mut out = Vec::new();
    while number > 0 {
        out.push(char::from(DIGITS[(number % to) as usize]));
        number /= to;
    }
    if negative {
        out.push('-');
    }
    Ok(out.into_iter().rev().collect())
}
