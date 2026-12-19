//! Ports `amble-v2-record.test.ts`.

use amble_relay::amble_v2_record::*;
use amble_relay::crypto::*;

fn key() -> SharedKey {
    let a = generate_key_pair();
    let b = generate_key_pair();
    derive_shared_key(&a.secret_key, &b.public_key).unwrap()
}

fn assert_rejects_header(length: usize, mutate: impl FnOnce(&mut [u8])) {
    let key = key();
    let mut header = vec![0; length];
    header[..4].copy_from_slice(&[2, 4, 1, 0]);
    mutate(&mut header);
    let error = decode_record(&key, &encrypt(&key, &header)).unwrap_err();
    assert_eq!(error.message(), "E2EE_PROTOCOL_ERROR");
}

#[test]
fn rejects_authenticated_malformed_version_headers() {
    assert_rejects_header(44, |h| h[0] = 1);
}

#[test]
fn rejects_authenticated_malformed_kind_headers() {
    assert_rejects_header(44, |h| h[1] = 6);
}

#[test]
fn rejects_authenticated_malformed_direction_headers() {
    assert_rejects_header(44, |h| h[2] = 3);
}

#[test]
fn rejects_authenticated_malformed_reserved_headers() {
    assert_rejects_header(44, |h| h[3] = 1);
}

#[test]
fn rejects_authenticated_malformed_sequence_headers() {
    assert_rejects_header(44, |h| h[4..8].copy_from_slice(&0x20_0000u32.to_be_bytes()));
}

#[test]
fn rejects_authenticated_malformed_short_headers() {
    assert_rejects_header(43, |_| {});
}

#[test]
fn rejects_ciphertext_tampering_and_unsafe_send_sequences() {
    let key = key();
    let mut record = EncryptedRecord {
        kind: RecordKind::Text,
        direction: Direction::Client,
        sequence: 1,
        session: random_session_bytes(),
        payload: vec![1],
    };
    let mut ciphertext = encode_record(&key, &record).unwrap();
    *ciphertext.last_mut().unwrap() ^= 1;
    assert!(decode_record(&key, &ciphertext).is_err());
    // Number.MAX_SAFE_INTEGER + 1
    record.sequence = 1 << 53;
    let error = encode_record(&key, &record).unwrap_err();
    assert_eq!(error.message(), "E2EE_PROTOCOL_ERROR");
}
