//! Base64 with the exact acceptance behaviour of the TypeScript side (`base64-js`).

use crate::error::Error;
use ::base64::engine::general_purpose::STANDARD;
use ::base64::Engine;

/// Canonical padded standard base64.
pub fn bytes_to_base64(bytes: &[u8]) -> String {
    STANDARD.encode(bytes)
}

/// Trims, accepts the URL-safe alphabet and missing padding, then decodes leniently.
pub fn base64_to_bytes(base64: &str) -> Result<Vec<u8>, Error> {
    let trimmed = js_trim(base64);
    let mut units: Vec<u16> = trimmed
        .encode_utf16()
        .map(|unit| match unit {
            0x2d => u16::from(b'+'),
            0x5f => u16::from(b'/'),
            other => other,
        })
        .collect();
    units.resize(units.len().next_multiple_of(4), u16::from(b'='));
    to_byte_array(&units)
}

/// `String.prototype.trim`.
pub(crate) fn js_trim(text: &str) -> &str {
    text.trim_matches(is_js_space)
}

/// The JavaScript `\s` class.
pub(crate) fn is_js_space(c: char) -> bool {
    (c.is_whitespace() && c != '\u{85}') || c == '\u{feff}'
}

/// `base64-js` `toByteArray`: characters outside the alphabet are read as zero bits
/// rather than rejected, so junk fails later at authentication, as it does in TypeScript.
pub(crate) fn to_byte_array(units: &[u16]) -> Result<Vec<u8>, Error> {
    let len = units.len();
    if !len.is_multiple_of(4) {
        return Err(Error::new("Invalid string. Length must be a multiple of 4"));
    }
    let valid = units
        .iter()
        .position(|&u| u == u16::from(b'='))
        .unwrap_or(len);
    let placeholders = if valid == len { 0 } else { 4 - valid % 4 };
    let size = ((valid + placeholders) * 3 / 4)
        .checked_sub(placeholders)
        .ok_or_else(|| Error::new("Invalid typed array length: -1"))?;
    let value = |index: usize| -> u32 {
        let unit = units.get(index).copied().unwrap_or(0);
        match u8::try_from(unit).unwrap_or(0) {
            c @ b'A'..=b'Z' => u32::from(c - b'A'),
            c @ b'a'..=b'z' => u32::from(c - b'a') + 26,
            c @ b'0'..=b'9' => u32::from(c - b'0') + 52,
            b'+' | b'-' => 62,
            b'/' | b'_' => 63,
            _ => 0,
        }
    };
    let mut out = Vec::with_capacity(size + 3);
    let full = if placeholders > 0 {
        valid.saturating_sub(4)
    } else {
        valid
    };
    let mut i = 0;
    while i < full {
        let tmp = value(i) << 18 | value(i + 1) << 12 | value(i + 2) << 6 | value(i + 3);
        out.extend_from_slice(&[(tmp >> 16) as u8, (tmp >> 8) as u8, tmp as u8]);
        i += 4;
    }
    if placeholders == 2 {
        out.push((value(i) << 2 | value(i + 1) >> 4) as u8);
    } else if placeholders == 1 {
        let tmp = value(i) << 10 | value(i + 1) << 4 | value(i + 2) >> 2;
        out.extend_from_slice(&[(tmp >> 8) as u8, tmp as u8]);
    }
    // Typed arrays ignore out-of-range writes and leave unwritten bytes zero.
    out.resize(size, 0);
    Ok(out)
}
