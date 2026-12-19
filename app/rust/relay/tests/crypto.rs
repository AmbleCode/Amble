//! Ports `crypto.test.ts`.

use amble_relay::crypto::*;

fn decrypt_text(shared_key: &SharedKey, ciphertext: &[u8]) -> String {
    String::from_utf8(decrypt(shared_key, ciphertext).unwrap()).unwrap()
}

fn bytes_from_hex(hex: &str) -> Vec<u8> {
    (0..hex.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&hex[i..i + 2], 16).unwrap())
        .collect()
}

#[test]
fn generates_a_valid_keypair() {
    let pair = generate_key_pair();
    assert_ne!(pair.secret_key, [0; 32]);
    assert_ne!(pair.public_key, [0; 32]);
}

#[test]
fn roundtrips_public_key_through_base64() {
    let pair = generate_key_pair();
    let exported = export_public_key(&pair.public_key).unwrap();
    assert!(!exported.is_empty());
    let imported = import_public_key(&exported).unwrap();
    assert_eq!(export_public_key(&imported).unwrap(), exported);
}

fn assert_rejects_encoding(encoded: &str) {
    let error = import_public_key(encoded).unwrap_err();
    assert_eq!(error.message(), "Invalid public key encoding");
}

#[test]
fn rejects_malformed_base64() {
    assert_rejects_encoding(&format!("{}=", "!".repeat(43)));
}

#[test]
fn rejects_noncanonical_base64() {
    assert_rejects_encoding(&format!("{}B=", "A".repeat(42)));
}

fn assert_rejects_decoded_length(length: usize) {
    let encoded = amble_relay::base64::bytes_to_base64(&vec![0; length]);
    let error = import_public_key(&encoded).unwrap_err();
    assert_eq!(error.message(), "Invalid public key length (expected 32)");
}

#[test]
fn rejects_a_short_decoded_key() {
    assert_rejects_decoded_length(31);
}

#[test]
fn rejects_an_oversized_decoded_key() {
    assert_rejects_decoded_length(33);
}

#[test]
fn derives_the_same_key_on_both_sides() {
    let daemon = generate_key_pair();
    let client = generate_key_pair();
    let daemon_b64 = export_public_key(&daemon.public_key).unwrap();
    let client_b64 = export_public_key(&client.public_key).unwrap();

    let seen_by_daemon = import_public_key(&client_b64).unwrap();
    let seen_by_client = import_public_key(&daemon_b64).unwrap();
    let daemon_shared = derive_shared_key(&daemon.secret_key, &seen_by_daemon).unwrap();
    let client_shared = derive_shared_key(&client.secret_key, &seen_by_client).unwrap();

    let message = "Hello, encrypted world!";
    let encrypted = encrypt(&daemon_shared, message.as_bytes());
    assert_eq!(decrypt_text(&client_shared, &encrypted), message);
}

fn assert_unsupported_peer_key(hex: &str) {
    let pair = generate_key_pair();
    let error = derive_shared_key(&pair.secret_key, &bytes_from_hex(hex)).unwrap_err();
    assert_eq!(error.message(), "Invalid peer public key");
}

#[test]
fn rejects_the_unsupported_key_1_peer_public_key() {
    assert_unsupported_peer_key(&"00".repeat(32));
}

#[test]
fn rejects_the_unsupported_key_2_peer_public_key() {
    assert_unsupported_peer_key(&format!("01{}", "00".repeat(31)));
}

#[test]
fn rejects_the_unsupported_key_3_peer_public_key() {
    assert_unsupported_peer_key("e0eb7a7c3b41b8ae1656e3faf19fc46ada098deb9c32b1fd866205165f49b800");
}

#[test]
fn rejects_the_unsupported_key_4_peer_public_key() {
    assert_unsupported_peer_key("5f9c95bca3508c24b1d0b1559c83ef5b04445cc4581c8e86d8224eddd09f1157");
}

#[test]
fn rejects_the_unsupported_key_5_peer_public_key() {
    assert_unsupported_peer_key(&format!("ec{}7f", "ff".repeat(30)));
}

#[test]
fn rejects_the_unsupported_key_6_peer_public_key() {
    assert_unsupported_peer_key(&format!("ed{}7f", "ff".repeat(30)));
}

#[test]
fn rejects_the_unsupported_key_7_peer_public_key() {
    assert_unsupported_peer_key(&format!("ee{}7f", "ff".repeat(30)));
}

fn assert_rejects_peer_length(length: usize) {
    let pair = generate_key_pair();
    let error = derive_shared_key(&pair.secret_key, &vec![0; length]).unwrap_err();
    assert_eq!(
        error.message(),
        "Invalid peer public key length (expected 32)"
    );
}

#[test]
fn rejects_a_short_peer_public_key() {
    assert_rejects_peer_length(31);
}

#[test]
fn rejects_an_oversized_peer_public_key() {
    assert_rejects_peer_length(33);
}

fn shared() -> SharedKey {
    let daemon = generate_key_pair();
    let client = generate_key_pair();
    derive_shared_key(&daemon.secret_key, &client.public_key).unwrap()
}

#[test]
fn roundtrips_a_string_message() {
    let key = shared();
    let plaintext = "Test message with unicode: 你好世界 🎉";
    let ciphertext = encrypt(&key, plaintext.as_bytes());
    assert!(ciphertext.len() > plaintext.encode_utf16().count());
    assert_eq!(decrypt_text(&key, &ciphertext), plaintext);
}

#[test]
fn roundtrips_binary_data() {
    let key = shared();
    let binary = [0u8, 1, 2, 255, 254, 253];
    assert_eq!(decrypt(&key, &encrypt(&key, &binary)).unwrap(), binary);
}

#[test]
fn fails_to_decrypt_with_wrong_key() {
    let (one, two, three) = (
        generate_key_pair(),
        generate_key_pair(),
        generate_key_pair(),
    );
    let correct = derive_shared_key(&one.secret_key, &two.public_key).unwrap();
    let wrong = derive_shared_key(&one.secret_key, &three.public_key).unwrap();
    assert!(decrypt(&wrong, &encrypt(&correct, b"secret")).is_err());
}

#[test]
fn produces_different_ciphertext_for_same_plaintext() {
    let key = shared();
    let plaintext = "Same message";
    let first = encrypt(&key, plaintext.as_bytes());
    let second = encrypt(&key, plaintext.as_bytes());
    assert_ne!(first, second);
    assert_eq!(decrypt_text(&key, &first), plaintext);
    assert_eq!(decrypt_text(&key, &second), plaintext);
}

#[test]
fn simulates_complete_daemon_client_key_exchange() {
    let daemon = generate_key_pair();
    let daemon_b64 = export_public_key(&daemon.public_key).unwrap();
    let client = generate_key_pair();
    let client_b64 = export_public_key(&client.public_key).unwrap();

    let daemon_on_client = import_public_key(&daemon_b64).unwrap();
    let client_shared = derive_shared_key(&client.secret_key, &daemon_on_client).unwrap();
    let client_on_daemon = import_public_key(&client_b64).unwrap();
    let daemon_shared = derive_shared_key(&daemon.secret_key, &client_on_daemon).unwrap();

    let from_daemon = encrypt(&daemon_shared, b"Message from daemon");
    let opened = decrypt_text(&client_shared, &from_daemon);
    assert_eq!(opened, "Message from daemon");
    let from_client = encrypt(&client_shared, b"Message from client");
    let opened = decrypt_text(&daemon_shared, &from_client);
    assert_eq!(opened, "Message from client");
}
