//! Counterparts of `noise/noise.test.ts`.

use amble_relay_noise::{
    create_noise_initiator, create_noise_responder, generate_noise_key_pair, CipherState,
    NoiseHandshake, NoiseInitiatorOptions, NoiseKeyPair, NoiseProtocolError, NoiseResponderOptions,
    NOISE_NK_PROTOCOL_NAME,
};
use serde_json::Value;

const VECTORS: &str = include_str!("../fixtures/nk-25519-chachapoly-sha256.json");

fn text(value: &Value) -> &str {
    value.as_str().expect("string field")
}

fn bytes(value: &Value) -> Vec<u8> {
    hex::decode(text(value)).expect("hex field")
}

fn key_pair_from_secret(value: &Value) -> NoiseKeyPair {
    NoiseKeyPair::from_secret_key(bytes(value).try_into().expect("32-byte secret"))
}

fn initiator_for(remote_static: &[u8], prologue: &[u8]) -> NoiseHandshake {
    create_noise_initiator(NoiseInitiatorOptions {
        remote_static,
        prologue,
        ephemeral: None,
    })
    .unwrap()
}

fn responder_for(local_static: &NoiseKeyPair, prologue: &[u8]) -> NoiseHandshake {
    create_noise_responder(NoiseResponderOptions {
        local_static,
        prologue,
        ephemeral: None,
    })
    .unwrap()
}

#[track_caller]
fn assert_fails<T: std::fmt::Debug>(result: Result<T, NoiseProtocolError>, message: &str) {
    assert_eq!(result.expect_err("expected an error").message(), message);
}

fn check_vector(index: usize, source_suffix: &str) {
    let fixture: Value = serde_json::from_str(VECTORS).unwrap();
    let vectors = fixture["vectors"].as_array().unwrap();
    assert_eq!(vectors.len(), 2, "every fixture vector needs a named test");
    let vector = &vectors[index];
    assert!(text(&vector["source"]).ends_with(source_suffix));

    assert_eq!(text(&vector["name"]), NOISE_NK_PROTOCOL_NAME);
    let responder_static = key_pair_from_secret(&vector["resp_static"]);
    assert_eq!(
        hex::encode(responder_static.public_key),
        text(&vector["init_remote_static"])
    );
    let mut initiator = create_noise_initiator(NoiseInitiatorOptions {
        remote_static: &bytes(&vector["init_remote_static"]),
        prologue: &bytes(&vector["init_prologue"]),
        ephemeral: Some(key_pair_from_secret(&vector["init_ephemeral"])),
    })
    .unwrap();
    let mut responder = create_noise_responder(NoiseResponderOptions {
        local_static: &responder_static,
        prologue: &bytes(&vector["resp_prologue"]),
        ephemeral: Some(key_pair_from_secret(&vector["resp_ephemeral"])),
    })
    .unwrap();

    let messages = vector["messages"].as_array().unwrap();
    let (m1, m2, transport) = (&messages[0], &messages[1], &messages[2..]);
    let msg1 = initiator.write_message(&bytes(&m1["payload"])).unwrap();
    assert_eq!(hex::encode(&msg1), text(&m1["ciphertext"]));
    let read1 = responder.read_message(&msg1).unwrap();
    assert_eq!(hex::encode(read1), text(&m1["payload"]));
    let msg2 = responder.write_message(&bytes(&m2["payload"])).unwrap();
    assert_eq!(hex::encode(&msg2), text(&m2["ciphertext"]));
    let read2 = initiator.read_message(&msg2).unwrap();
    assert_eq!(hex::encode(read2), text(&m2["payload"]));
    assert!(initiator.is_complete());
    assert!(responder.is_complete());
    if let Some(expected) = vector.get("handshake_hash") {
        assert_eq!(hex::encode(initiator.handshake_hash()), text(expected));
        assert_eq!(hex::encode(responder.handshake_hash()), text(expected));
    }

    let mut initiator_keys = initiator.split().unwrap();
    let mut responder_keys = responder.split().unwrap();
    assert!(!transport.is_empty());
    for (index, message) in transport.iter().enumerate() {
        let (sender, receiver) = if index % 2 == 0 {
            (&mut initiator_keys.send, &mut responder_keys.receive)
        } else {
            (&mut responder_keys.send, &mut initiator_keys.receive)
        };
        let ciphertext = sender
            .encrypt_with_ad(&[], &bytes(&message["payload"]))
            .unwrap();
        assert_eq!(hex::encode(&ciphertext), text(&message["ciphertext"]));
        let plaintext = receiver.decrypt_with_ad(&[], &ciphertext).unwrap();
        assert_eq!(hex::encode(plaintext), text(&message["payload"]));
    }
}

#[test]
fn matches_vector_from_cacophony() {
    check_vector(0, "/cacophony.txt");
}

#[test]
fn matches_vector_from_noise_c_basic() {
    check_vector(1, "/noise-c-basic.txt");
}

#[test]
fn rejects_a_replayed_reflected_or_out_of_order_transport_message() {
    let daemon = generate_noise_key_pair();
    let mut initiator = initiator_for(&daemon.public_key, b"test");
    let mut responder = responder_for(&daemon, b"test");
    responder
        .read_message(&initiator.write_message(&[]).unwrap())
        .unwrap();
    initiator
        .read_message(&responder.write_message(&[]).unwrap())
        .unwrap();
    let mut client = initiator.split().unwrap();
    let mut server = responder.split().unwrap();
    let auth = "authentication failed";

    let first = client.send.encrypt_with_ad(&[], &[1]).unwrap();
    let second = client.send.encrypt_with_ad(&[], &[2]).unwrap();
    assert_eq!(server.receive.decrypt_with_ad(&[], &first).unwrap(), [1]);
    // duplicate
    assert_fails(server.receive.decrypt_with_ad(&[], &first), auth);
    // a failed attempt did not advance the counter: the genuine next record still decrypts
    assert_eq!(server.receive.decrypt_with_ad(&[], &second).unwrap(), [2]);
    // reflection: a record the client sent, handed back to the client
    assert_fails(client.receive.decrypt_with_ad(&[], &second), auth);
    // out of order
    let third = client.send.encrypt_with_ad(&[], &[3]).unwrap();
    let fourth = client.send.encrypt_with_ad(&[], &[4]).unwrap();
    assert_fails(server.receive.decrypt_with_ad(&[], &fourth), auth);
    assert_eq!(server.receive.decrypt_with_ad(&[], &third).unwrap(), [3]);
    assert_eq!(server.receive.decrypt_with_ad(&[], &fourth).unwrap(), [4]);
}

#[test]
fn a_recorded_first_message_cannot_derive_the_keys_of_a_fresh_responder() {
    let daemon = generate_noise_key_pair();
    let mut initiator = initiator_for(&daemon.public_key, b"test");
    let msg1 = initiator.write_message(&[]).unwrap();
    let mut original = responder_for(&daemon, b"test");
    original.read_message(&msg1).unwrap();
    initiator
        .read_message(&original.write_message(&[]).unwrap())
        .unwrap();
    let mut client_keys = initiator.split().unwrap();
    let record = client_keys.send.encrypt_with_ad(&[], &[7]).unwrap();

    let mut replay_target = responder_for(&daemon, b"test");
    replay_target.read_message(&msg1).unwrap();
    replay_target.write_message(&[]).unwrap();
    let mut replay_keys = replay_target.split().unwrap();
    assert_fails(
        replay_keys.receive.decrypt_with_ad(&[], &record),
        "authentication failed",
    );
}

#[test]
fn rejects_a_low_order_remote_ephemeral_and_a_wrong_responder_key() {
    let daemon = generate_noise_key_pair();
    let mut responder = responder_for(&daemon, b"test");
    let zero_ephemeral = [0u8; 32 + 16];
    assert_fails(
        responder.read_message(&zero_ephemeral),
        "invalid DH public key",
    );

    let other = generate_noise_key_pair();
    let mut initiator = initiator_for(&other.public_key, b"test");
    let mut victim = responder_for(&daemon, b"test");
    assert_fails(
        victim.read_message(&initiator.write_message(&[]).unwrap()),
        "authentication failed",
    );
}

#[test]
fn stops_at_the_last_nonce_in_both_directions_and_keeps_state_on_a_failed_tag() {
    const MAX: u64 = u64::MAX;
    let key: [u8; 32] = std::array::from_fn(|i| i as u8 + 1);
    let mut sender = CipherState::new();
    let mut receiver = CipherState::new();
    sender.initialize_key_with_nonce(Some(key), MAX - 1);
    receiver.initialize_key_with_nonce(Some(key), MAX - 1);
    let last = sender.encrypt_with_ad(&[], &[1, 2, 3]).unwrap();
    assert_eq!(sender.nonce(), MAX);
    assert_fails(sender.encrypt_with_ad(&[], &[4]), "nonce exhausted");
    assert_eq!(sender.nonce(), MAX);

    let mut tampered = last.clone();
    tampered[0] ^= 1;
    assert_fails(
        receiver.decrypt_with_ad(&[], &tampered),
        "authentication failed",
    );
    assert_eq!(receiver.nonce(), MAX - 1);
    assert_eq!(receiver.decrypt_with_ad(&[], &last).unwrap(), [1, 2, 3]);
    assert_eq!(receiver.nonce(), MAX);
    assert_fails(receiver.decrypt_with_ad(&[], &last), "nonce exhausted");
}

#[test]
fn refuses_to_proceed_out_of_turn_or_after_completion() {
    let daemon = generate_noise_key_pair();
    let mut initiator = initiator_for(&daemon.public_key, &[]);
    let mut responder = responder_for(&daemon, &[]);
    assert_fails(
        responder.write_message(&[]),
        "handshake message out of turn",
    );
    assert_fails(initiator.split(), "handshake incomplete");
    responder
        .read_message(&initiator.write_message(&[]).unwrap())
        .unwrap();
    assert_fails(
        initiator.write_message(&[]),
        "handshake message out of turn",
    );
    initiator
        .read_message(&responder.write_message(&[]).unwrap())
        .unwrap();
    assert_fails(initiator.read_message(&[]), "handshake complete");
    initiator.split().unwrap();
    assert_fails(initiator.split(), "handshake already split");
}

// Rust-only: behaviour the TypeScript suite does not cover.

#[test]
fn rejects_bad_key_lengths_and_message_sizes() {
    let daemon = generate_noise_key_pair();
    let short = create_noise_initiator(NoiseInitiatorOptions {
        remote_static: &[1; 31],
        prologue: &[],
        ephemeral: None,
    });
    assert_eq!(
        short.err().map(|e| e.message()),
        Some("remote static key must be 32 bytes")
    );

    // 32-byte ephemeral + 16-byte tag leave 65487 bytes of payload.
    let mut largest = initiator_for(&daemon.public_key, &[]);
    assert_eq!(largest.write_message(&vec![0; 65487]).unwrap().len(), 65535);
    let mut initiator = initiator_for(&daemon.public_key, &[]);
    assert_fails(
        initiator.write_message(&vec![0; 65488]),
        "handshake message too large",
    );
    let mut responder = responder_for(&daemon, &[]);
    assert_fails(
        responder.read_message(&vec![0; 65536]),
        "handshake message too large",
    );
    assert_fails(
        responder.read_message(&[0; 31]),
        "handshake message truncated",
    );
}

#[test]
fn a_cleared_cipher_fails_closed_and_an_unkeyed_one_passes_through() {
    let mut cipher = CipherState::new();
    assert_eq!(cipher.encrypt_with_ad(&[], b"abc").unwrap(), b"abc");
    assert_eq!(cipher.decrypt_with_ad(&[], b"abc").unwrap(), b"abc");
    assert_eq!(cipher.nonce(), 0);
    cipher.initialize_key(Some([9; 32]));
    cipher.clear();
    assert!(!cipher.has_key());
    assert_eq!(cipher.nonce(), u64::MAX);
    assert_fails(cipher.encrypt_with_ad(&[], b"abc"), "nonce exhausted");
    assert_fails(cipher.decrypt_with_ad(&[], b"abc"), "nonce exhausted");
}
