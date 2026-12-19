//! Ports for the devices domain.

/// `NATIVE_CLIPBOARD_MAX_BYTES`.
pub const NATIVE_CLIPBOARD_MAX_BYTES: usize = 65_536;

/// `isValidNativeClipboardText`. A Rust string cannot hold a lone surrogate.
pub fn is_valid_native_clipboard_text(text: &str) -> bool {
    !text.contains('\0') && text.len() <= NATIVE_CLIPBOARD_MAX_BYTES
}
