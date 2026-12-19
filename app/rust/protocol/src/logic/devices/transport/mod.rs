//! Ports of the byte and terminal transports: binary frames, chunking, network tunnel, SSH,
//! terminal input, snapshots and launch profiles.

pub mod chunked;
pub mod diff;
pub mod frames;
pub mod input_mode;
pub mod key_input;
pub mod profiles;
pub mod snapshot;
pub mod ssh;
pub mod tunnel;

/// The old `terminal-stream-protocol` import path.
pub mod terminal_stream_protocol {
    pub use super::frames::{
        decode_terminal_stream_frame, encode_terminal_stream_frame, TerminalStreamFrame,
        TerminalStreamOpcode,
    };
}

/// Largest WebSocket message the daemon accepts.
pub const MAX_WEBSOCKET_MESSAGE_BYTES: usize = 100 * 1024 * 1024;

/// `new TextDecoder().decode(bytes)`: drops one leading BOM and replaces bad sequences.
pub(crate) fn decode_text(bytes: &[u8]) -> String {
    String::from_utf8_lossy(strip_bom(bytes)).into_owned()
}

/// `new TextDecoder("utf-8", { fatal: true }).decode(bytes)`; `None` where it throws.
pub(crate) fn decode_text_fatal(bytes: &[u8]) -> Option<String> {
    String::from_utf8(strip_bom(bytes).to_vec()).ok()
}

fn strip_bom(bytes: &[u8]) -> &[u8] {
    bytes.strip_prefix(b"\xef\xbb\xbf").unwrap_or(bytes)
}
