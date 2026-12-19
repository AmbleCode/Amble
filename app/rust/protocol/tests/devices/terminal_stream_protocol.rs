//! Counterpart of `terminal-stream-protocol.test.ts`.

use amble_protocol::logic::devices::transport::{frames, terminal_stream_protocol as legacy};

type Decode = fn(&[u8]) -> Option<frames::TerminalStreamFrame<'_>>;

#[test]
fn keeps_the_old_import_path_compatible_with_terminal_binary_frames() {
    // The same type, not a copy of it.
    let opcode: frames::TerminalStreamOpcode = legacy::TerminalStreamOpcode::Output;
    assert!(std::ptr::fn_addr_eq(
        legacy::encode_terminal_stream_frame
            as fn(frames::TerminalStreamOpcode, i64, &[u8]) -> Vec<u8>,
        frames::encode_terminal_stream_frame
            as fn(frames::TerminalStreamOpcode, i64, &[u8]) -> Vec<u8>,
    ));
    assert!(std::ptr::fn_addr_eq(
        legacy::decode_terminal_stream_frame as Decode,
        frames::decode_terminal_stream_frame as Decode,
    ));

    let payload = b"hello";
    let encoded = legacy::encode_terminal_stream_frame(opcode, 7, payload);

    assert_eq!(encoded[0], frames::TerminalStreamOpcode::Output as u8);
    assert_eq!(encoded[1], 7);
    assert_eq!(&encoded[2..], payload);

    assert_eq!(
        frames::decode_terminal_stream_frame(&encoded),
        Some(frames::TerminalStreamFrame {
            opcode,
            slot: 7,
            payload,
        })
    );
}
