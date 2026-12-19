//! Byte-for-byte compatibility with vectors produced by the TypeScript relay
//! (`fixtures/generate.mts`). Lives in the crate to replay the generator's random stream.

#[path = "../tests/common/mod.rs"]
mod common;

use crate::amble_v2_record::{
    decode_record, encode_record, Direction, EncryptedRecord, RecordKind,
};
use crate::base64::{base64_to_bytes, bytes_to_base64};
use crate::crypto::*;
use crate::random::deterministic;
use crate::*;
use common::{collector, settle, MockTransport};
use serde_json::Value;

fn vectors() -> Value {
    serde_json::from_str(include_str!("../fixtures/vectors.json")).unwrap()
}

fn str_of<'a>(value: &'a Value, key: &str) -> &'a str {
    value[key].as_str().unwrap()
}

fn bytes_of(value: &Value, key: &str) -> Vec<u8> {
    base64_to_bytes(str_of(value, key)).unwrap()
}

#[test]
fn box_vectors_match_tweetnacl() {
    deterministic::start();
    for case in vectors()["boxes"].as_array().unwrap() {
        let secret = bytes_of(case, "secretKey");
        let pair = KeyPair::from_secret_key(secret.clone().try_into().unwrap());
        assert_eq!(bytes_to_base64(&pair.public_key), str_of(case, "publicKey"));
        let shared = derive_shared_key(&secret, &bytes_of(case, "peerPublicKey")).unwrap();
        assert_eq!(shared.as_bytes()[..], bytes_of(case, "sharedKey"));
        let plaintext = bytes_of(case, "plaintext");
        let bundle = bytes_of(case, "bundle");
        assert_eq!(encrypt(&shared, &plaintext), bundle);
        assert_eq!(decrypt(&shared, &bundle).unwrap(), plaintext);
    }
}

#[test]
fn base64_acceptance_matches_typescript() {
    let outcome = |result: Result<Vec<u8>, Error>| match result {
        Ok(bytes) => serde_json::json!({ "ok": bytes_to_base64(&bytes) }),
        Err(error) => serde_json::json!({ "error": error.message() }),
    };
    for case in vectors()["base64"].as_array().unwrap() {
        let input = str_of(case, "input");
        let mut expected = case.clone();
        let expected = expected.as_object_mut().unwrap();
        expected.remove("input");
        let secret_key = expected.remove("secretKey").unwrap();
        assert_eq!(
            outcome(base64_to_bytes(input)),
            Value::Object(expected.clone()),
            "{input:?}"
        );
        assert_eq!(
            outcome(import_secret_key(input).map(Vec::from)),
            secret_key,
            "{input:?}"
        );
    }
}

#[test]
fn record_vectors_match_typescript() {
    let all = vectors();
    let key = SharedKey::from_bytes(bytes_of(&all, "recordKey").try_into().unwrap());
    deterministic::start();
    for case in all["records"].as_array().unwrap() {
        let record = EncryptedRecord {
            kind: match case["kind"].as_u64().unwrap() {
                1 => RecordKind::Offer,
                2 => RecordKind::Confirm,
                3 => RecordKind::Ack,
                4 => RecordKind::Text,
                _ => RecordKind::Binary,
            },
            direction: if case["direction"] == 1 {
                Direction::Client
            } else {
                Direction::Daemon
            },
            sequence: case["sequence"].as_u64().unwrap(),
            session: bytes_of(case, "session").try_into().unwrap(),
            payload: bytes_of(case, "payload"),
        };
        let bundle = bytes_of(case, "bundle");
        assert_eq!(encode_record(&key, &record).unwrap(), bundle);
        assert_eq!(decode_record(&key, &bundle).unwrap(), record);
    }
}

#[tokio::test(start_paused = true)]
async fn invalid_hello_errors_match_typescript() {
    let all = vectors();
    let pair = KeyPair::from_secret_key(bytes_of(&all, "daemonSecretKey").try_into().unwrap());
    for case in all["invalidHellos"].as_array().unwrap() {
        let transport = MockTransport::new();
        let pending = create_daemon_channel(transport.clone(), pair.clone(), Default::default());
        transport.deliver(str_of(case, "input"), false).await;
        let error = pending.await.err().expect("hello must be rejected");
        assert_eq!(error.message(), str_of(case, "error"));
    }
}

fn frame(value: &Value) -> Frame {
    match value["text"].as_str() {
        Some(text) => text.into(),
        None => Frame::Binary(bytes_of(value, "binary")),
    }
}

/// Runs a whole session in Rust and compares every wire frame with the TypeScript run.
macro_rules! transcript {
    ($name:ident, $key:literal, $daemon:path, $client:path) => {
        #[tokio::test(start_paused = true)]
        async fn $name() {
            let all = vectors();
            let pair =
                KeyPair::from_secret_key(bytes_of(&all, "daemonSecretKey").try_into().unwrap());
            let public_key = bytes_to_base64(&pair.public_key);
            deterministic::start();
            let (daemon_side, client_side) = MockTransport::pair();
            let (to_daemon, daemon_sink) = collector::<Frame>();
            let (to_client, client_sink) = collector::<Frame>();
            let daemon = $daemon(
                daemon_side.clone(),
                pair,
                EncryptedChannelEvents::new().on_message(daemon_sink),
            );
            let client = $client(
                client_side.clone(),
                &public_key,
                EncryptedChannelEvents::new().on_message(client_sink),
            )
            .unwrap();
            let daemon = daemon.await.unwrap();
            settle().await;

            let (mut expect_daemon, mut expect_client) = (Vec::new(), Vec::new());
            for message in all["messages"].as_array().unwrap() {
                if message["from"] == "client" {
                    client.send(frame(message)).await.unwrap();
                    expect_daemon.push(frame(message));
                } else {
                    daemon.send(frame(message)).await.unwrap();
                    expect_client.push(frame(message));
                }
                settle().await;
            }

            let expected = all[$key].as_array().unwrap();
            for (from, transport) in [("client", &client_side), ("daemon", &daemon_side)] {
                let wire: Vec<Frame> = expected
                    .iter()
                    .filter(|f| f["from"] == from)
                    .map(frame)
                    .collect();
                assert_eq!(transport.sent(), wire, "{from} frames");
                assert!(transport.closes().is_empty());
            }
            assert_eq!(*to_daemon.lock().unwrap(), expect_daemon);
            assert_eq!(*to_client.lock().unwrap(), expect_client);
        }
    };
}

transcript!(
    legacy_channel_transcript_matches_typescript,
    "v1",
    create_daemon_channel,
    create_client_channel
);
transcript!(
    amble_v2_channel_transcript_matches_typescript,
    "v2",
    create_amble_v2_daemon_channel,
    create_amble_v2_client_channel
);
