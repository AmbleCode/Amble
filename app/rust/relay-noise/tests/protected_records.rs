//! Counterparts of `protected-records.test.ts`.

use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;

use amble_relay_noise::{
    decode_protected_record, encode_protected_record, protected_record_byte_length, CipherState,
    FrameKind, NoiseProtocolError, MAX_CHUNK_DATA_BYTES,
};

const MAX: usize = MAX_CHUNK_DATA_BYTES;

thread_local! {
    static ALLOCATED: Cell<usize> = const { Cell::new(0) };
}

/// Counts bytes requested per thread, so a test can bound what a call allocates.
struct Counting;

unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        let _ = ALLOCATED.try_with(|total| total.set(total.get() + layout.size()));
        System.alloc(layout)
    }

    unsafe fn dealloc(&self, pointer: *mut u8, layout: Layout) {
        System.dealloc(pointer, layout)
    }
}

#[global_allocator]
static ALLOCATOR: Counting = Counting;

fn pair() -> (CipherState, CipherState) {
    let key: [u8; 32] = std::array::from_fn(|i| i as u8 + 1);
    let mut sender = CipherState::new();
    let mut receiver = CipherState::new();
    sender.initialize_key(Some(key));
    receiver.initialize_key(Some(key));
    (sender, receiver)
}

fn frame_of(length: usize) -> Vec<u8> {
    (0..length).map(|i| (i * 7 + 3) as u8).collect()
}

fn encode(kind: FrameKind, frame: &[u8], sender: &mut CipherState) -> Vec<u8> {
    encode_protected_record(kind, frame, sender).unwrap()
}

/// Re-encrypts one chunk's plaintext under the next sender nonce.
fn reencrypt(sender: &mut CipherState, plaintext: &[u8]) -> Vec<u8> {
    let ct = sender.encrypt_with_ad(&[], plaintext).unwrap();
    let mut out = (ct.len() as u16).to_be_bytes().to_vec();
    out.extend(ct);
    out
}

fn chunk_plaintext(kind: u8, flags: u8, total: u32, data: &[u8]) -> Vec<u8> {
    let mut plaintext = vec![kind, flags];
    plaintext.extend(total.to_be_bytes());
    plaintext.extend(data);
    plaintext
}

fn first_chunk_length(record: &[u8]) -> usize {
    2 + usize::from(u16::from_be_bytes([record[0], record[1]]))
}

#[track_caller]
fn assert_rejects(record: &[u8], receiver: &mut CipherState, message: &str) {
    let result: Result<_, NoiseProtocolError> = decode_protected_record(record, receiver);
    assert_eq!(result.expect_err("expected an error").message(), message);
}

fn round_trips(kind: FrameKind, length: usize) {
    let (mut sender, mut receiver) = pair();
    let frame = frame_of(length);
    let record = encode(kind, &frame, &mut sender);
    assert_eq!(
        record.len() as u64,
        protected_record_byte_length(length as u64)
    );
    let decoded = decode_protected_record(&record, &mut receiver).unwrap();
    assert_eq!(decoded.kind, kind);
    assert!(decoded.data == frame);
    assert_eq!(receiver.nonce(), sender.nonce());
}

#[test]
fn round_trips_empty_text() {
    round_trips(FrameKind::Text, 0);
}

#[test]
fn round_trips_empty_binary() {
    round_trips(FrameKind::Binary, 0);
}

#[test]
fn round_trips_small_binary() {
    round_trips(FrameKind::Binary, 100);
}

#[test]
fn round_trips_exactly_one_chunk() {
    round_trips(FrameKind::Text, MAX);
}

#[test]
fn round_trips_one_byte_over_a_chunk() {
    round_trips(FrameKind::Binary, MAX + 1);
}

#[test]
fn round_trips_exact_multiple_of_chunks() {
    round_trips(FrameKind::Text, MAX * 3);
}

#[test]
fn round_trips_three_and_a_bit_chunks() {
    round_trips(FrameKind::Binary, MAX * 3 + 17);
}

#[test]
fn rejects_two_valid_records_concatenated_into_one_message() {
    let (mut sender, mut receiver) = pair();
    let mut both = encode(FrameKind::Text, &frame_of(10), &mut sender);
    both.extend(encode(FrameKind::Text, &frame_of(10), &mut sender));
    assert_rejects(&both, &mut receiver, "record length mismatch");
}

#[test]
fn rejects_a_multi_chunk_record_split_across_messages() {
    let (mut sender, mut receiver) = pair();
    let record = encode(FrameKind::Binary, &frame_of(MAX + 5), &mut sender);
    let first_only = &record[..first_chunk_length(&record)];
    assert_rejects(first_only, &mut receiver, "record length mismatch");
}

#[test]
fn rejects_a_record_whose_complete_final_chunk_is_removed() {
    let (mut sender, mut receiver) = pair();
    let record = encode(FrameKind::Binary, &frame_of(MAX * 2), &mut sender);
    let truncated = &record[..first_chunk_length(&record)];
    assert_rejects(truncated, &mut receiver, "record length mismatch");
}

#[test]
fn rejects_zero_chunks_and_trailing_bytes() {
    let (mut sender, mut receiver) = pair();
    assert_rejects(&[], &mut receiver, "empty record");
    let mut record = encode(FrameKind::Text, &frame_of(3), &mut sender);
    record.push(0);
    assert_rejects(&record, &mut receiver, "record length mismatch");
}

#[test]
fn rejects_an_extra_zero_byte_final_chunk_after_an_exact_multiple_frame() {
    let (mut sender, mut receiver) = pair();
    let total = MAX as u32;
    let mut forged = reencrypt(
        &mut sender,
        &chunk_plaintext(0x00, 0x01, total, &frame_of(MAX)),
    );
    forged.extend(reencrypt(
        &mut sender,
        &chunk_plaintext(0x00, 0x02, total, &[]),
    ));
    assert_rejects(&forged, &mut receiver, "record length mismatch");
}

#[test]
fn rejects_reserved_flags_invalid_kind_changed_kind_and_changed_total_length() {
    let two = MAX as u32 + 1;
    let first = chunk_plaintext(0x00, 0x01, two, &frame_of(MAX));
    let cases: [(Vec<Vec<u8>>, &str); 5] = [
        (
            vec![chunk_plaintext(0x00, 0x01 | 0x02 | 0x04, 1, &[1])],
            "reserved flag set",
        ),
        (
            vec![chunk_plaintext(0x02, 0x03, 1, &[1])],
            "invalid frame kind",
        ),
        (
            vec![first.clone(), chunk_plaintext(0x01, 0x02, two, &[1])],
            "frame kind changed inside record",
        ),
        // The TypeScript case: its extra byte fails the record length check on
        // the first chunk, before the changed length is ever read.
        (
            vec![first.clone(), chunk_plaintext(0x00, 0x02, two + 1, &[1, 2])],
            "record length mismatch",
        ),
        // Rust addition: same record size, so the changed length itself is seen.
        (
            vec![first, chunk_plaintext(0x00, 0x02, two + 1, &[1])],
            "frame length changed inside record",
        ),
    ];
    for (plaintexts, message) in cases {
        let (mut sender, mut receiver) = pair();
        let forged: Vec<u8> = plaintexts
            .iter()
            .flat_map(|pt| reencrypt(&mut sender, pt))
            .collect();
        assert_rejects(&forged, &mut receiver, message);
    }
}

#[test]
fn rejects_a_tampered_chunk_without_advancing_past_it_and_later_chunks_never_escape() {
    let (mut sender, mut receiver) = pair();
    let mut record = encode(FrameKind::Binary, &frame_of(MAX + 5), &mut sender);
    record[2 + 10] ^= 0x01;
    assert_rejects(&record, &mut receiver, "authentication failed");
    assert_eq!(receiver.nonce(), 0);
}

#[test]
fn rejects_a_record_whose_header_claims_more_bytes_than_it_carries_before_allocating() {
    let (mut sender, mut receiver) = pair();
    let claimed = 64 * 1024 * 1024;
    let forged = reencrypt(&mut sender, &chunk_plaintext(0x01, 0x01, claimed, &[1]));
    let before = ALLOCATED.get();
    assert_rejects(&forged, &mut receiver, "record length mismatch");
    assert!(ALLOCATED.get() - before < 1024 * 1024);
    // A relay that truncates a genuine large record gets the same answer.
    let (mut s2, mut r2) = pair();
    let genuine = encode(FrameKind::Binary, &frame_of(MAX * 2 + 1), &mut s2);
    let first_chunk_only = &genuine[..2 + 6 + MAX + 16];
    assert_rejects(first_chunk_only, &mut r2, "record length mismatch");
    assert_eq!(r2.nonce(), 1);
}

#[test]
fn a_record_delivered_twice_fails_the_second_time() {
    let (mut sender, mut receiver) = pair();
    let record = encode(FrameKind::Text, &frame_of(20), &mut sender);
    decode_protected_record(&record, &mut receiver).unwrap();
    assert_rejects(&record, &mut receiver, "authentication failed");
}
