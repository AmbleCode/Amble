//! Retry and deadline behaviour that the TypeScript tests do not cover directly.

mod common;

use amble_relay::crypto::{export_public_key, generate_key_pair};
use amble_relay::*;
use common::{collector, MockTransport};
use std::time::Duration;

async fn advance(millis: u64) {
    tokio::time::sleep(Duration::from_millis(millis)).await;
}

fn daemon_public_key() -> String {
    export_public_key(&generate_key_pair().public_key).unwrap()
}

#[tokio::test(start_paused = true)]
async fn legacy_client_retries_hello_every_second_until_ready() {
    let transport = MockTransport::new();
    let _channel =
        create_client_channel(transport.clone(), &daemon_public_key(), Default::default()).unwrap();
    advance(999).await;
    assert_eq!(transport.sent().len(), 1);
    advance(2002).await;
    assert_eq!(transport.sent().len(), 4);
    transport.deliver(r#"{"type":"e2ee_ready"}"#, false).await;
    advance(5000).await;
    assert_eq!(transport.sent().len(), 4);
}

#[tokio::test(start_paused = true)]
async fn amble_v2_client_times_out_after_ten_seconds() {
    let transport = MockTransport::new();
    let (closed, on_close) = collector::<(u16, String)>();
    let channel = create_amble_v2_client_channel(
        transport.clone(),
        &daemon_public_key(),
        EncryptedChannelEvents::new().on_close(move |c, r| on_close((c, r.to_owned()))),
    )
    .unwrap();
    advance(9999).await;
    assert!(closed.lock().unwrap().is_empty());
    assert_eq!(transport.sent().len(), 10);
    advance(2).await;
    let timeout = (4001, "E2EE_HANDSHAKE_TIMEOUT".to_owned());
    assert_eq!(*closed.lock().unwrap(), std::slice::from_ref(&timeout));
    assert_eq!(transport.closes(), [timeout]);
    assert_eq!(
        channel.diagnostic_reason(),
        Some(E2eeDiagnosticReason::HandshakeTimeout)
    );
    advance(5000).await;
    assert_eq!(transport.sent().len(), 10);
}

#[tokio::test(start_paused = true)]
async fn amble_v2_daemon_times_out_without_a_hello() {
    let transport = MockTransport::new();
    let pending =
        create_amble_v2_daemon_channel(transport.clone(), generate_key_pair(), Default::default());
    let error = pending.await.err().expect("handshake must time out");
    assert_eq!(error.message(), "E2EE_HANDSHAKE_TIMEOUT");
    assert_eq!(
        transport.closes(),
        [(4001, "E2EE_HANDSHAKE_TIMEOUT".to_owned())]
    );
}

#[tokio::test(start_paused = true)]
async fn amble_v2_client_requires_an_update_from_a_legacy_daemon() {
    let transport = MockTransport::new();
    let channel =
        create_amble_v2_client_channel(transport.clone(), &daemon_public_key(), Default::default())
            .unwrap();
    transport.deliver(r#"{"type":"e2ee_ready"}"#, false).await;
    assert_eq!(
        transport.closes(),
        [(4004, "E2EE_UPDATE_REQUIRED".to_owned())]
    );
    let error = channel.send("late").await.unwrap_err();
    assert_eq!(error.message(), "E2EE_PROTOCOL_ERROR");
}
