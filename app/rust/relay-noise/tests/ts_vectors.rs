//! Byte and error parity against vectors produced by the TypeScript code
//! (`fixtures/generate-protected-records.mjs`).

use amble_relay_noise::{
    decode_protected_record, encode_protected_record, protected_record_byte_length, CipherState,
    FrameKind,
};
use serde_json::Value;
use sha2::{Digest, Sha256};

const VECTORS: &str = include_str!("../fixtures/protected-records.json");

fn fixture() -> Value {
    serde_json::from_str(VECTORS).unwrap()
}

fn text(value: &Value) -> &str {
    value.as_str().expect("string field")
}

fn number(value: &Value) -> u64 {
    value.as_u64().expect("number field")
}

fn list(value: &Value) -> &[Value] {
    value.as_array().expect("array field")
}

fn cipher(nonce: u64) -> CipherState {
    let mut state = CipherState::new();
    state.initialize_key_with_nonce(Some(std::array::from_fn(|i| i as u8 + 1)), nonce);
    state
}

fn frame_of(length: u64) -> Vec<u8> {
    (0..length).map(|i| (i * 7 + 3) as u8).collect()
}

fn digest(bytes: &[u8]) -> String {
    hex::encode(Sha256::digest(bytes))
}

#[test]
fn record_lengths_match_typescript() {
    for pair in list(&fixture()["lengths"]) {
        let frame = number(&pair[0]);
        assert_eq!(protected_record_byte_length(frame), number(&pair[1]));
    }
}

#[test]
fn encoded_records_match_typescript_bytes() {
    let fixture = fixture();
    let sessions = list(&fixture["sessions"]);
    assert!(!sessions.is_empty());
    for session in sessions {
        let nonce = text(&session["startNonce"]).parse().unwrap();
        let (mut sender, mut receiver) = (cipher(nonce), cipher(nonce));
        for expected in list(&session["records"]) {
            let kind = match text(&expected["kind"]) {
                "text" => FrameKind::Text,
                "binary" => FrameKind::Binary,
                other => panic!("unknown kind {other}"),
            };
            let frame = frame_of(number(&expected["length"]));
            let record = encode_protected_record(kind, &frame, &mut sender).unwrap();
            assert_eq!(record.len() as u64, number(&expected["recordLength"]));
            assert_eq!(digest(&record), text(&expected["sha256"]));
            if let Some(full) = expected.get("hex") {
                assert_eq!(hex::encode(&record), text(full));
            }
            let decoded = decode_protected_record(&record, &mut receiver).unwrap();
            assert_eq!(decoded.kind, kind);
            assert!(decoded.data == frame);
        }
        assert_eq!(sender.nonce(), receiver.nonce());
    }
}

#[test]
fn malformed_records_fail_like_typescript() {
    let fixture = fixture();
    let cases = list(&fixture["errors"]);
    assert!(!cases.is_empty());
    for case in cases {
        let name = text(&case["name"]);
        let record = match case.get("hex") {
            Some(full) => hex::decode(text(full)).unwrap(),
            None => {
                let mut sender = cipher(0);
                let mut record = Vec::new();
                for chunk in list(&case["chunks"]) {
                    let mut plaintext =
                        vec![number(&chunk["kind"]) as u8, number(&chunk["flags"]) as u8];
                    plaintext.extend((number(&chunk["total"]) as u32).to_be_bytes());
                    plaintext.extend(frame_of(number(&chunk["dataLength"])));
                    let ciphertext = sender.encrypt_with_ad(&[], &plaintext).unwrap();
                    record.extend((ciphertext.len() as u16).to_be_bytes());
                    record.extend(ciphertext);
                }
                assert_eq!(digest(&record), text(&case["sha256"]), "{name}");
                record
            }
        };
        let mut receiver = cipher(0);
        let error = decode_protected_record(&record, &mut receiver).expect_err(name);
        assert_eq!(error.message(), text(&case["error"]), "{name}");
        assert_eq!(
            receiver.nonce().to_string(),
            text(&case["receiverNonce"]),
            "{name}"
        );
    }
}
