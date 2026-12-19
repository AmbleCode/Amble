//! Counterpart of `binary-frames/terminal.test.ts`.

use amble_protocol::logic::devices::transport::frames::*;
use serde_json::{json, Value};

#[test]
fn encodes_output_frames_as_opcode_plus_slot_plus_payload() {
    let payload = b"hello";
    let encoded = encode_terminal_stream_frame(TerminalStreamOpcode::Output, 7, payload);

    assert_eq!(encoded[0], TerminalStreamOpcode::Output as u8);
    assert_eq!(encoded[1], 7);
    assert_eq!(&encoded[2..], payload);

    assert_eq!(
        decode_terminal_stream_frame(&encoded),
        Some(TerminalStreamFrame {
            opcode: TerminalStreamOpcode::Output,
            slot: 7,
            payload,
        })
    );
}

#[test]
fn round_trips_claim_and_update_resize_payloads() {
    for intent in ["claim", "update"] {
        let input = json!({ "rows": 24, "cols": 80, "intent": intent });
        let payload = encode_terminal_resize_payload(&input);
        assert_eq!(decode_terminal_resize_payload(&payload), Some(input));
    }
}

#[test]
fn accepts_legacy_resize_payloads_without_an_intent() {
    let input = json!({ "rows": 24, "cols": 80 });
    let payload = encode_terminal_resize_payload(&input);
    assert_eq!(decode_terminal_resize_payload(&payload), Some(input));
}

#[test]
fn round_trips_snapshot_payloads() {
    let state = json!({
        "rows": 1,
        "cols": 2,
        "grid": [[{ "char": "A" }, { "char": "B" }]],
        "scrollback": [],
        "cursor": { "row": 0, "col": 2 },
    });
    let payload = encode_terminal_snapshot_payload(&state);
    assert_eq!(decode_terminal_snapshot_payload(&payload), Some(state));
}

#[test]
fn rejects_unknown_opcodes() {
    assert_eq!(decode_terminal_stream_frame(&[0xff, 0x01, 0x02]), None);
}

#[test]
fn rejects_frames_without_a_slot_byte() {
    assert_eq!(
        decode_terminal_stream_frame(&[TerminalStreamOpcode::Output as u8]),
        None
    );
}

#[test]
fn rejects_malformed_json_payloads() {
    assert_eq!(decode_terminal_resize_payload(b"{"), None);
    assert_eq!(decode_terminal_snapshot_payload(b"{"), None);
}

#[test]
fn rejects_invalid_resize_and_snapshot_shapes() {
    let resize = json!({ "rows": "24", "cols": 80 }).to_string();
    assert_eq!(decode_terminal_resize_payload(resize.as_bytes()), None);
    let snapshot = json!({
        "rows": 1, "cols": 1, "grid": [[{ "char": "A" }]], "scrollback": [],
    })
    .to_string();
    assert_eq!(decode_terminal_snapshot_payload(snapshot.as_bytes()), None);
}

#[test]
fn ignores_unknown_fields_in_resize_and_snapshot_payloads() {
    // Protocol schemas are non-strict: unknown keys are stripped, not rejected.
    let resize = json!({ "rows": 24, "cols": 80, "extra": true }).to_string();
    assert_eq!(
        decode_terminal_resize_payload(resize.as_bytes()),
        Some(json!({ "rows": 24, "cols": 80 }))
    );

    let snapshot = json!({
        "rows": 1,
        "cols": 1,
        "grid": [[{ "char": "A", "extra": true }]],
        "scrollback": [],
        "cursor": { "row": 0, "col": 1 },
    })
    .to_string();
    let decoded: Value = decode_terminal_snapshot_payload(snapshot.as_bytes()).unwrap();
    assert_eq!(decoded["grid"][0][0], json!({ "char": "A" }));
}
