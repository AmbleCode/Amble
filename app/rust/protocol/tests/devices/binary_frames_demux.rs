//! Counterpart of `binary-frames/demux.test.ts`.

use amble_protocol::logic::devices::transport::frames::*;

#[test]
fn routes_terminal_frames_by_opcode() {
    let bytes = encode_terminal_stream_frame(TerminalStreamOpcode::Input, 7, b"ls");
    assert_eq!(
        decode_binary_frame(&bytes),
        Ok(Some(BinaryFrame::Terminal(TerminalStreamFrame {
            opcode: TerminalStreamOpcode::Input,
            slot: 7,
            payload: b"ls",
        })))
    );
}

#[test]
fn routes_file_transfer_frames_by_opcode() {
    let bytes = encode_file_transfer_frame(FileTransferInput::Chunk {
        request_id: "req-upload",
        payload: b"hello",
    })
    .unwrap();
    assert_eq!(
        decode_binary_frame(&bytes),
        Ok(Some(BinaryFrame::FileTransfer(FileTransferFrame::Chunk {
            request_id: "req-upload".into(),
            payload: b"hello",
        })))
    );
}

#[test]
fn rejects_unknown_binary_opcodes() {
    assert_eq!(decode_binary_frame(&[0xff, 0]), Ok(None));
}

#[test]
fn wraps_terminal_and_file_frames_unchanged_and_leaves_their_direct_interpretation_intact() {
    let frames = [
        encode_terminal_stream_frame(TerminalStreamOpcode::Input, 7, b"echo"),
        encode_file_transfer_frame(FileTransferInput::Chunk {
            request_id: "upload",
            payload: &[0, 255, 128, 1],
        })
        .unwrap(),
    ];
    for payload in &frames {
        let wire = encode_host_route_frame("channel", payload).unwrap();
        assert_eq!(
            decode_binary_frame(&wire),
            Ok(Some(BinaryFrame::HostRoute(HostRouteFrame {
                route_id: "channel".into(),
                payload,
            })))
        );
        assert_eq!(&wire[10..], &payload[..]);
        assert_eq!(
            decode_binary_frame(decode_host_route_frame(&wire).unwrap().payload),
            decode_binary_frame(payload)
        );
    }
}

#[test]
fn rejects_truncated_oversized_identifiers_and_invalid_utf8_without_throwing() {
    for bytes in [
        &[0x30_u8][..],
        &[0x30, 0, 4, 65],
        &[0x30, 0, 0],
        &[0x30, 1, 1],
        &[0x30, 0, 1, 255],
    ] {
        assert_eq!(decode_binary_frame(bytes), Ok(None), "{bytes:?}");
    }
    assert_eq!(
        encode_host_route_frame(&"a".repeat(MAX_HOST_ROUTE_ID_BYTES + 1), &[]),
        Err("Invalid host route ID")
    );
}

#[test]
fn decodes_replay_opcodes_directly_and_inside_a_host_route() {
    for opcode in [
        TerminalStreamOpcode::ReplayBegin,
        TerminalStreamOpcode::ReplayData,
        TerminalStreamOpcode::ReplayEnd,
    ] {
        let payload = "界 replay".as_bytes();
        let bytes = encode_terminal_stream_frame(opcode, 12, payload);
        let expected = Ok(Some(BinaryFrame::Terminal(TerminalStreamFrame {
            opcode,
            slot: 12,
            payload,
        })));
        assert_eq!(decode_binary_frame(&bytes), expected);
        let wire = encode_host_route_frame("host", &bytes).unwrap();
        let Ok(Some(BinaryFrame::HostRoute(route))) = decode_binary_frame(&wire) else {
            panic!("Missing host route");
        };
        assert_eq!(decode_binary_frame(route.payload), expected);
    }
}
