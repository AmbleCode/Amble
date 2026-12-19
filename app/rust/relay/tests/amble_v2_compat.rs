//! Ports `amble-v2-compat.test.ts`. The clock is pinned where the TypeScript
//! tests read the real one, so the previous-release cases keep running after
//! the retirement date.

#[path = "common/link.rs"]
mod link;

use amble_relay::*;
use link::{at, pipe, settle, BEFORE_RETIREMENT_MS, RETIREMENT_MS};
use std::sync::{Arc, Mutex};

fn b64_key(pair: &KeyPair) -> String {
    export_public_key(&pair.public_key).unwrap()
}

fn collector() -> (
    Arc<Mutex<Vec<Frame>>>,
    impl Fn(Frame) + Send + Sync + 'static,
) {
    let values: Arc<Mutex<Vec<Frame>>> = Arc::default();
    let sink = values.clone();
    (values, move |value| sink.lock().unwrap().push(value))
}

fn daemon_options(pair: &KeyPair, now_ms: i64) -> DaemonSecureChannelOptions {
    let mut options = DaemonSecureChannelOptions::new(pair.clone());
    options.clock = at(now_ms);
    options
}

fn v2_client_options(daemon_public_key_b64: String, now_ms: i64) -> ClientSecureChannelOptions {
    let mut options = ClientSecureChannelOptions::new(daemon_public_key_b64);
    options.peer_protocol = Some(PeerProtocol::AmbleV2);
    options.clock = at(now_ms);
    options
}

#[tokio::test(start_paused = true)]
async fn updated_daemon_admits_a_previous_release_client_and_exchanges_both_frame_kinds() {
    let key = generate_key_pair();
    let (client, daemon) = pipe();
    let (received, sink) = collector();
    let mut options = daemon_options(&key, BEFORE_RETIREMENT_MS);
    options.events = SecureChannelEvents::new().on_message(sink);
    let opening = open_daemon_secure_channel(daemon, options);
    let old = create_amble_v2_client_channel(client, &b64_key(&key), Default::default()).unwrap();
    let secure = opening.await.unwrap();
    settle().await;
    assert!(old.is_open());
    assert_eq!(secure.security_mode().unwrap(), SecurityMode::Legacy);
    old.send("ping").await.unwrap();
    old.send(vec![1, 2, 3]).await.unwrap();
    settle().await;
    let received = received.lock().unwrap().clone();
    assert_eq!(received.len(), 2);
    assert_eq!(received[0], Frame::from("ping"));
}

#[tokio::test(start_paused = true)]
async fn updated_client_reaches_a_previous_release_daemon_when_told_the_peer_protocol() {
    let key = generate_key_pair();
    let (client, daemon) = pipe();
    let (received, sink) = collector();
    let old_daemon = create_amble_v2_daemon_channel(
        daemon,
        key.clone(),
        EncryptedChannelEvents::new().on_message(sink),
    );
    let options = v2_client_options(b64_key(&key), BEFORE_RETIREMENT_MS);
    let secure = open_client_secure_channel(client, options).unwrap();
    old_daemon.await.unwrap();
    settle().await;
    assert!(secure.is_open());
    secure.send("hello".into()).await.unwrap();
    settle().await;
    let received = received.lock().unwrap().clone();
    assert_eq!(received, [Frame::from("hello")]);
}

#[tokio::test(start_paused = true)]
async fn a_protected_minimum_refuses_a_previous_release_client() {
    let key = generate_key_pair();
    let (client, daemon) = pipe();
    let options = daemon_options(&key, BEFORE_RETIREMENT_MS).minimum(SecurityMode::Protected);
    let opening = open_daemon_secure_channel(daemon, options);
    let _old = create_amble_v2_client_channel(client, &b64_key(&key), Default::default()).unwrap();
    let error = opening.await.err().expect("must be refused");
    assert!(matches!(error, SecureChannelError::Rejected(_)));
}

#[tokio::test(start_paused = true)]
async fn a_protected_client_minimum_refuses_to_speak_amble_v2() {
    let (client, _daemon) = pipe();
    let mut options = v2_client_options(b64_key(&generate_key_pair()), BEFORE_RETIREMENT_MS);
    options.minimum_mode = SecurityMode::Protected;
    let error = open_client_secure_channel(client, options)
        .err()
        .expect("must be refused");
    assert!(matches!(error, SecureChannelError::Rejected(_)));
}

#[test]
fn uses_2026_12_25_as_the_owners_date_and_keeps_v2_until_it_starts() {
    assert_eq!(AMBLE_V2_RETIREMENT_DATE, "2026-12-25");
    // 2026-12-24T23:59:59.999Z and 2026-12-25T00:00:00.000Z.
    assert!(!amble_v2_retired_at(RETIREMENT_MS - 1));
    assert!(amble_v2_retired_at(RETIREMENT_MS));
}

fn assert_update_required(error: SecureChannelError) {
    let rejected = error.rejected().expect("a policy rejection");
    assert_eq!(rejected.close_code, 4004);
    assert_eq!(rejected.close_reason, "E2EE_UPDATE_REQUIRED");
}

#[tokio::test(start_paused = true)]
async fn refuses_a_v2_only_peer_with_the_close_its_own_client_understands() {
    let key = generate_key_pair();
    let (client, daemon) = pipe();
    let opening = open_daemon_secure_channel(daemon, daemon_options(&key, RETIREMENT_MS));
    let _old = create_amble_v2_client_channel(client, &b64_key(&key), Default::default()).unwrap();
    assert_update_required(opening.await.err().expect("must be refused"));
}

#[tokio::test(start_paused = true)]
async fn a_new_client_does_not_speak_the_retired_protocol() {
    let (client, _daemon) = pipe();
    let options = v2_client_options(b64_key(&generate_key_pair()), RETIREMENT_MS);
    assert_update_required(
        open_client_secure_channel(client, options)
            .err()
            .expect("must be refused"),
    );
}
