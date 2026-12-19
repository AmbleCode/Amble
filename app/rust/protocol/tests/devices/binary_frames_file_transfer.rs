//! Counterpart of `binary-frames/file-transfer.test.ts`.

use amble_protocol::logic::devices::transport::frames::*;
use serde_json::json;

const MODIFIED_AT: &str = "2026-05-02T00:00:00.000Z";

fn metadata(size: f64) -> FileBeginMetadata {
    FileBeginMetadata {
        mime: "image/png".into(),
        size,
        encoding: "binary".into(),
        modified_at: MODIFIED_AT.into(),
        revision: None,
        file_name: None,
    }
}

#[test]
fn uses_non_terminal_opcodes() {
    let terminal = TerminalStreamOpcode::ALL.map(|opcode| opcode as u8);
    assert!(!terminal.contains(&FILE_BEGIN));
    assert!(!terminal.contains(&FILE_CHUNK));
    assert!(!terminal.contains(&FILE_END));
}

#[test]
fn encodes_file_begin_as_opcode_plus_request_id_prefix_plus_json_metadata() {
    let input = json!({
        "mime": "image/png", "size": 6, "encoding": "binary", "modifiedAt": MODIFIED_AT,
    });
    let encoded = encode_file_transfer_frame(FileTransferInput::Begin {
        request_id: "req-1",
        metadata: &input,
    })
    .unwrap();
    let request_id = b"req-1";
    let text = format!(
        r#"{{"mime":"image/png","size":6,"encoding":"binary","modifiedAt":"{MODIFIED_AT}"}}"#
    );

    assert_eq!(decode_terminal_stream_frame(&encoded), None);
    assert_eq!(encoded[0], FILE_BEGIN);
    assert_eq!(usize::from(encoded[1]), request_id.len());
    let end = 2 + request_id.len();
    assert_eq!(&encoded[2..end], request_id);
    assert_eq!(
        usize::from(u16::from_be_bytes([encoded[end], encoded[end + 1]])),
        text.len()
    );
    assert_eq!(&encoded[end + 2..], text.as_bytes());

    assert_eq!(
        decode_file_transfer_frame(&encoded),
        Some(FileTransferFrame::Begin {
            request_id: "req-1".into(),
            metadata: metadata(6.0),
            payload: &[],
        })
    );
}

#[test]
fn encodes_file_chunk_as_opcode_plus_request_id_prefix_plus_binary_payload() {
    let payload = [0, 1, 2, 253, 254, 255];
    let encoded = encode_file_transfer_frame(FileTransferInput::Chunk {
        request_id: "req-1",
        payload: &payload,
    })
    .unwrap();
    let request_id = b"req-1";

    assert_eq!(encoded[0], FILE_CHUNK);
    assert_eq!(usize::from(encoded[1]), request_id.len());
    assert_eq!(&encoded[2..2 + request_id.len()], request_id);
    assert_eq!(&encoded[2 + request_id.len()..], payload);
    let decoded = decode_file_transfer_frame(&encoded);

    assert_eq!(
        decoded,
        Some(FileTransferFrame::Chunk {
            request_id: "req-1".into(),
            payload: &payload,
        })
    );
    assert_eq!(decoded.unwrap().payload(), payload);
}

#[test]
fn encodes_file_end_as_opcode_plus_request_id_prefix_only() {
    let encoded = encode_file_transfer_frame(FileTransferInput::End {
        request_id: "req-1",
    })
    .unwrap();
    let request_id = b"req-1";
    let mut expected = vec![FILE_END, request_id.len() as u8];
    expected.extend_from_slice(request_id);
    assert_eq!(encoded, expected);

    assert_eq!(
        decode_file_transfer_frame(&encoded),
        Some(FileTransferFrame::End {
            request_id: "req-1".into(),
            payload: &[],
        })
    );
}

#[test]
fn rejects_malformed_metadata_but_ignores_unknown_metadata_fields() {
    let negative = json!({
        "mime": "image/png", "size": -1, "encoding": "binary", "modifiedAt": MODIFIED_AT,
    });
    let encoded = encode_file_transfer_frame(FileTransferInput::Begin {
        request_id: "req-1",
        metadata: &negative,
    })
    .unwrap();
    assert_eq!(decode_file_transfer_frame(&encoded), None);

    let text = json!({
        "mime": "image/png", "size": 1, "encoding": "binary", "modifiedAt": MODIFIED_AT,
        "extra": true,
    })
    .to_string();
    let request_id = b"req-1";
    let mut encoded = vec![FILE_BEGIN, request_id.len() as u8];
    encoded.extend_from_slice(request_id);
    encoded.extend_from_slice(&(text.len() as u16).to_be_bytes());
    encoded.extend_from_slice(text.as_bytes());

    // Non-strict: the unknown `extra` key is stripped and the frame still decodes.
    assert_eq!(
        decode_file_transfer_frame(&encoded),
        Some(FileTransferFrame::Begin {
            request_id: "req-1".into(),
            metadata: metadata(1.0),
            payload: &[],
        })
    );
}

#[test]
fn rejects_malformed_request_id_prefixes_and_frame_tails() {
    assert_eq!(decode_file_transfer_frame(&[FILE_END, 0]), None);
    assert_eq!(decode_file_transfer_frame(&[FILE_END, 6, 1]), None);

    let request_id = b"req-1";
    let mut encoded = vec![FILE_END, request_id.len() as u8];
    encoded.extend_from_slice(request_id);
    encoded.push(1);
    assert_eq!(decode_file_transfer_frame(&encoded), None);
}
