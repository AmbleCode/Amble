//! Ports `e2ee-diagnostics.test.ts`.

mod common;

use amble_relay::amble_v2_record::decode_record;
use amble_relay::base64::bytes_to_base64;
use amble_relay::crypto::*;
use amble_relay::*;
use common::{settle, text, MockTransport};
use serde_json::json;

#[test]
fn distinguishes_authenticated_bad_headers_from_failed_authentication() {
    let a = generate_key_pair();
    let b = generate_key_pair();
    let key = derive_shared_key(&a.secret_key, &b.public_key).unwrap();

    let error = decode_record(&key, &encrypt(&key, &[0; 44])).unwrap_err();
    assert_eq!(error.message(), "E2EE_PROTOCOL_ERROR");
    let reason = e2ee_diagnostic_reason(&error);
    assert_eq!(reason, E2eeDiagnosticReason::MalformedFrame);

    let error = decode_record(&key, &[0; 30]).unwrap_err();
    assert_eq!(error.message(), "Decryption failed");
    let reason = e2ee_diagnostic_reason(&error);
    assert_eq!(reason, E2eeDiagnosticReason::DecryptAuthFailure);
}

enum Failure {
    Close,
    Malformed,
    Version,
}

async fn preserves_handshake_wire_closure(failure: Failure) {
    let transport = MockTransport::new();
    let pending =
        create_amble_v2_daemon_channel(transport.clone(), generate_key_pair(), Default::default());
    let (reason, code, close_code) = match failure {
        Failure::Close => ("closed_during_handshake", "E2EE_PROTOCOL_ERROR", 4001),
        Failure::Malformed => ("malformed_frame", "E2EE_PROTOCOL_ERROR", 4001),
        Failure::Version => ("version_mismatch", "E2EE_UPDATE_REQUIRED", 4004),
    };
    match failure {
        Failure::Close => transport.peer_closed(1006, ""),
        Failure::Malformed => transport.deliver("{broken", false).await,
        Failure::Version => {
            let hello = r#"{"type":"e2ee_hello","version":1}"#;
            transport.deliver(hello, false).await
        }
    }
    let error = pending.await.err().expect("handshake must fail");
    assert_eq!(error.message(), code);
    assert_eq!(e2ee_diagnostic_reason(&error).as_str(), reason);
    assert!(transport.closes().contains(&(close_code, code.to_owned())));
}

#[tokio::test(start_paused = true)]
async fn preserves_handshake_wire_closure_for_close() {
    preserves_handshake_wire_closure(Failure::Close).await;
}

#[tokio::test(start_paused = true)]
async fn preserves_handshake_wire_closure_for_malformed() {
    preserves_handshake_wire_closure(Failure::Malformed).await;
}

#[tokio::test(start_paused = true)]
async fn preserves_handshake_wire_closure_for_version() {
    preserves_handshake_wire_closure(Failure::Version).await;
}

async fn separates_local_protocol_failure(wrong_direction: bool) {
    let transport = MockTransport::new();
    let pending =
        create_amble_v2_daemon_channel(transport.clone(), generate_key_pair(), Default::default());
    let hello = json!({
        "type": "e2ee_hello",
        "version": 2,
        "key": export_public_key(&generate_key_pair().public_key).unwrap(),
        "nonce": bytes_to_base64(&random_session_bytes()),
    });
    transport.deliver(hello.to_string(), false).await;
    settle().await;
    assert_eq!(transport.sent().len(), 1);
    let expected = if wrong_direction {
        let own = text(&transport.sent()[0]).to_owned();
        transport.deliver(own, false).await;
        "protocol_error"
    } else {
        transport.peer_closed(1006, "E2EE_PROTOCOL_ERROR");
        "closed_during_handshake"
    };
    let error = pending.await.err().expect("handshake must fail");
    assert_eq!(error.message(), "E2EE_PROTOCOL_ERROR");
    assert_eq!(e2ee_diagnostic_reason(&error).as_str(), expected);
}

#[tokio::test(start_paused = true)]
async fn separates_local_protocol_failure_from_wrong_direction_after_hello() {
    separates_local_protocol_failure(true).await;
}

#[tokio::test(start_paused = true)]
async fn separates_local_protocol_failure_from_transport_close_after_hello() {
    separates_local_protocol_failure(false).await;
}
