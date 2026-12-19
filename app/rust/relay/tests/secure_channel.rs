//! Ports `secure-channel.test.ts`.

#[path = "common/link.rs"]
mod link;

use amble_relay::base64::{base64_to_bytes, bytes_to_base64};
use amble_relay::*;
use amble_relay_noise::{
    create_noise_initiator, decode_protected_record, encode_protected_record,
    protected_record_byte_length, FrameKind, NoiseInitiatorOptions, MAX_CHUNK_DATA_BYTES,
};
use link::{link, message, settle, settle_ms, LinkEnd};
use serde_json::{json, Value};
use std::sync::{Arc, Mutex};
use std::time::Duration;

type Log<T> = Arc<Mutex<Vec<T>>>;
type Channel = Arc<dyn SecureChannel>;

fn collector<T: Send + 'static>() -> (Log<T>, impl Fn(T) + Send + Sync + 'static) {
    let values: Log<T> = Arc::default();
    let sink = values.clone();
    (values, move |value| sink.lock().unwrap().push(value))
}

fn taken<T: Clone>(log: &Log<T>) -> Vec<T> {
    log.lock().unwrap().clone()
}

fn b64_key(pair: &KeyPair) -> String {
    export_public_key(&pair.public_key).unwrap()
}

fn text(text: &str) -> Frame {
    Frame::Text(text.to_owned())
}

fn bytes(length: usize) -> Frame {
    Frame::Binary((0..length).map(|i| (i * 13 + 1) as u8).collect())
}

fn wire_text(message: &TransportMessage) -> &str {
    match &message.data {
        Frame::Text(text) => text,
        Frame::Binary(_) => panic!("expected a text frame"),
    }
}

fn wire_bytes(message: &TransportMessage) -> &[u8] {
    match &message.data {
        Frame::Binary(bytes) => bytes,
        Frame::Text(_) => panic!("expected a binary frame"),
    }
}

fn is_hello(message: &TransportMessage) -> bool {
    matches!(&message.data, Frame::Text(text) if text.contains("\"e2ee_hello\""))
}

fn ready_frames(frames: &[TransportMessage]) -> Vec<Frame> {
    frames
        .iter()
        .map(|m| m.data.clone())
        .filter(|data| matches!(data, Frame::Text(t) if t.contains("\"e2ee_ready\"")))
        .collect()
}

fn closed_with(end: &LinkEnd, code: u16) -> bool {
    end.closes().iter().any(|(c, _)| *c == code)
}

fn chunk_wire_length(frame_bytes: usize) -> usize {
    protected_record_byte_length(frame_bytes as u64) as usize
}

fn daemon_options(pair: &KeyPair) -> DaemonSecureChannelOptions {
    DaemonSecureChannelOptions::new(pair.clone())
}

fn client_options(pair: &KeyPair) -> ClientSecureChannelOptions {
    ClientSecureChannelOptions::new(b64_key(pair))
}

fn open_client(transport: &Arc<LinkEnd>, options: ClientSecureChannelOptions) -> Channel {
    open_client_secure_channel(transport.clone(), options).unwrap()
}

struct Pair {
    client_end: Arc<LinkEnd>,
    daemon_end: Arc<LinkEnd>,
    daemon_key_pair: KeyPair,
    client: Channel,
    daemon: Channel,
    daemon_received: Log<Frame>,
    client_received: Log<Frame>,
}

async fn open_protected_pair() -> Pair {
    let (client_end, daemon_end) = link();
    let daemon_key_pair = generate_key_pair();
    let (daemon_received, daemon_sink) = collector::<Frame>();
    let (client_received, client_sink) = collector::<Frame>();
    let (opened, open_sink) = collector::<()>();
    let mut options = daemon_options(&daemon_key_pair);
    options.events = SecureChannelEvents::new().on_message(daemon_sink);
    let daemon = open_daemon_secure_channel(daemon_end.clone(), options);
    let mut options = client_options(&daemon_key_pair);
    options.events = SecureChannelEvents::new()
        .on_open(move || open_sink(()))
        .on_message(client_sink);
    let client = open_client(&client_end, options);
    let daemon = daemon.await.unwrap();
    settle().await;
    assert_eq!(taken(&opened).len(), 1);
    Pair {
        client_end,
        daemon_end,
        daemon_key_pair,
        client,
        daemon,
        daemon_received,
        client_received,
    }
}

/// Records the first frame the client sends from now on.
fn capture_first(end: &LinkEnd) -> Log<TransportMessage> {
    let (captured, _) = collector::<TransportMessage>();
    let sink = captured.clone();
    end.intercept(move |frame| {
        let mut captured = sink.lock().unwrap();
        if captured.is_empty() {
            captured.push(frame.clone());
        }
        Some(frame.clone())
    });
    captured
}

#[tokio::test(start_paused = true)]
async fn negotiates_protected_mode_between_two_updated_peers_and_carries_both_frame_kinds() {
    let pair = open_protected_pair().await;
    assert_eq!(
        pair.client.security_mode().unwrap(),
        SecurityMode::Protected
    );
    assert_eq!(
        pair.daemon.security_mode().unwrap(),
        SecurityMode::Protected
    );

    pair.client.send(text("hello daemon")).await.unwrap();
    pair.client.send(bytes(5)).await.unwrap();
    pair.daemon.send(text("hello client")).await.unwrap();
    pair.daemon.send(bytes(7)).await.unwrap();
    settle().await;

    assert_eq!(
        taken(&pair.daemon_received),
        [text("hello daemon"), bytes(5)]
    );
    assert_eq!(
        taken(&pair.client_received),
        [text("hello client"), bytes(7)]
    );
}

#[tokio::test(start_paused = true)]
async fn sends_both_text_and_binary_records_as_binary_frames_without_base64_overhead_when_negotiated(
) {
    let pair = open_protected_pair().await;
    pair.client_end.clear_sent();
    pair.daemon_end.clear_sent();

    let json_text = json!({"type": "session", "message": {"text": "héllo ".repeat(200)}});
    let json_text = json_text.to_string();
    let expected_text_wire = chunk_wire_length(json_text.len());
    let legacy_base64_wire = 4 * expected_text_wire.div_ceil(3);
    let expected_binary_wire = chunk_wire_length(3);

    pair.client.send(text(&json_text)).await.unwrap();
    pair.client.send(bytes(3)).await.unwrap();
    pair.daemon.send(text(&json_text)).await.unwrap();
    pair.daemon.send(bytes(3)).await.unwrap();
    settle().await;

    let to_daemon = pair.client_end.sent();
    let to_client = pair.daemon_end.sent();
    let kinds =
        |frames: &[TransportMessage]| frames.iter().map(|f| f.is_binary).collect::<Vec<_>>();
    assert_eq!(kinds(&to_daemon), [true, true]);
    assert_eq!(kinds(&to_client), [true, true]);

    let client_text_wire = wire_bytes(&to_daemon[0]);
    let daemon_text_wire = wire_bytes(&to_client[0]);
    assert_eq!(client_text_wire.len(), expected_text_wire);
    assert_eq!(daemon_text_wire.len(), expected_text_wire);
    assert!((client_text_wire.len() as f64) < legacy_base64_wire as f64 * 0.76);
    assert!(!String::from_utf8_lossy(client_text_wire).contains("héllo"));

    for channel in [&pair.client, &pair.daemon] {
        assert_eq!(
            channel.outbound_wire_byte_length(&text(&json_text)),
            expected_text_wire
        );
        assert_eq!(
            channel.outbound_wire_byte_length(&bytes(3)),
            expected_binary_wire
        );
    }

    assert_eq!(taken(&pair.daemon_received), [text(&json_text), bytes(3)]);
    assert_eq!(taken(&pair.client_received), [text(&json_text), bytes(3)]);
}

fn to_base64_text_frame(frame: &TransportMessage) -> TransportMessage {
    match &frame.data {
        Frame::Binary(data) => message(bytes_to_base64(data)),
        Frame::Text(_) => frame.clone(),
    }
}

/// Rewrites every frame but the second to base64 text.
fn base64_all_but_second(end: &LinkEnd) {
    let mut sent = 0;
    end.intercept(move |frame| {
        sent += 1;
        Some(if sent == 2 {
            frame.clone()
        } else {
            to_base64_text_frame(frame)
        })
    });
}

#[tokio::test(start_paused = true)]
async fn interoperates_with_older_peers_sending_base64_text_frames_in_both_directions() {
    // Old client (base64 text frames for text, binary for binary) <-> new daemon.
    let old_client = open_protected_pair().await;
    old_client.client_end.clear_sent();
    old_client.daemon_end.clear_sent();
    base64_all_but_second(&old_client.client_end);

    let large_text = "a".repeat(MAX_CHUNK_DATA_BYTES + 123);
    for data in [text("from old client"), bytes(9), text(&large_text)] {
        old_client.client.send(data).await.unwrap();
    }
    old_client
        .daemon
        .send(text("from new daemon"))
        .await
        .unwrap();
    old_client.daemon.send(bytes(11)).await.unwrap();
    settle_ms(100).await;

    let kinds: Vec<bool> = old_client
        .daemon_end
        .sent()
        .iter()
        .map(|f| f.is_binary)
        .collect();
    assert_eq!(kinds, [true, true]);
    assert_eq!(
        taken(&old_client.daemon_received),
        [text("from old client"), bytes(9), text(&large_text)]
    );
    assert_eq!(
        taken(&old_client.client_received),
        [text("from new daemon"), bytes(11)]
    );

    // New client <-> old daemon (base64 text frames for text, binary for binary).
    let old_daemon = open_protected_pair().await;
    old_daemon.client_end.clear_sent();
    old_daemon.daemon_end.clear_sent();
    base64_all_but_second(&old_daemon.daemon_end);

    old_daemon
        .client
        .send(text("from new client"))
        .await
        .unwrap();
    old_daemon.client.send(bytes(6)).await.unwrap();
    for data in [text("from old daemon"), bytes(8), text(&large_text)] {
        old_daemon.daemon.send(data).await.unwrap();
    }
    settle_ms(100).await;

    let kinds: Vec<bool> = old_daemon
        .client_end
        .sent()
        .iter()
        .map(|f| f.is_binary)
        .collect();
    assert_eq!(kinds, [true, true]);
    assert_eq!(
        taken(&old_daemon.daemon_received),
        [text("from new client"), bytes(6)]
    );
    assert_eq!(
        taken(&old_daemon.client_received),
        [text("from old daemon"), bytes(8), text(&large_text)]
    );
}

#[tokio::test(start_paused = true)]
async fn falls_back_to_base64_text_frames_when_a_peer_negotiates_binary_ciphertext_false() {
    let (client_end, daemon_end) = link();
    let daemon_key_pair = generate_key_pair();
    let (daemon_received, daemon_sink) = collector::<Frame>();
    let mut options = daemon_options(&daemon_key_pair);
    options.events = SecureChannelEvents::new().on_message(daemon_sink);
    let daemon = open_daemon_secure_channel(daemon_end.clone(), options);

    let mut initiator = create_noise_initiator(NoiseInitiatorOptions {
        remote_static: &daemon_key_pair.public_key,
        prologue: b"paseo-relay-e2ee/1",
        ephemeral: None,
    })
    .unwrap();
    let msg1 = initiator.write_message(&[0x01, 0x00]).unwrap();
    let legacy_key_pair = generate_key_pair();
    let hello = json!({
        "type": "e2ee_hello",
        "key": b64_key(&legacy_key_pair),
        "protected": {"v": 1, "message": bytes_to_base64(&msg1)},
    })
    .to_string();

    // The client end has no handler: the test reads what the daemon sent.
    client_end.send(text(&hello)).await.unwrap();
    let daemon = daemon.await.unwrap();
    let ready: Value = serde_json::from_str(wire_text(&daemon_end.sent()[0])).unwrap();
    let msg2 = base64_to_bytes(ready["protected"]["message"].as_str().unwrap()).unwrap();
    assert_eq!(initiator.read_message(&msg2).unwrap(), [0x01, 0x00]);
    let mut keys = initiator.split().unwrap();
    daemon_end.clear_sent();

    let text_payload = "base64 fallback text";
    daemon.send(text(text_payload)).await.unwrap();
    daemon.send(bytes(5)).await.unwrap();
    settle().await;

    let frames = daemon_end.sent();
    let kinds: Vec<bool> = frames.iter().map(|f| f.is_binary).collect();
    assert_eq!(kinds, [false, false]);
    assert_eq!(
        daemon.outbound_wire_byte_length(&text(text_payload)),
        4 * chunk_wire_length(text_payload.len()).div_ceil(3)
    );
    assert_eq!(
        daemon.outbound_wire_byte_length(&bytes(5)),
        4 * chunk_wire_length(5).div_ceil(3)
    );

    let mut decode = |frame: &TransportMessage| {
        let record = base64_to_bytes(wire_text(frame)).unwrap();
        decode_protected_record(&record, &mut keys.receive).unwrap()
    };
    let decoded_text = decode(&frames[0]);
    assert_eq!(decoded_text.kind, FrameKind::Text);
    assert_eq!(decoded_text.data, text_payload.as_bytes());
    let decoded_binary = decode(&frames[1]);
    assert_eq!(decoded_binary.kind, FrameKind::Binary);
    assert_eq!(Frame::Binary(decoded_binary.data), bytes(5));

    // The daemon still accepts base64-encoded records from the client.
    let record =
        encode_protected_record(FrameKind::Text, b"client fallback", &mut keys.send).unwrap();
    client_end
        .send(text(&bytes_to_base64(&record)))
        .await
        .unwrap();
    settle().await;
    assert_eq!(taken(&daemon_received), [text("client fallback")]);
}

#[tokio::test(start_paused = true)]
async fn carries_frames_larger_than_one_noise_message() {
    let pair = open_protected_pair().await;
    let big = bytes(MAX_CHUNK_DATA_BYTES * 2 + 100);
    pair.client.send(big.clone()).await.unwrap();
    settle_ms(100).await;
    assert_eq!(taken(&pair.daemon_received), [big]);
}

#[tokio::test(start_paused = true)]
async fn flushes_sends_queued_before_the_handshake_completes_in_order() {
    let (client_end, daemon_end) = link();
    let daemon_key_pair = generate_key_pair();
    let (daemon_received, daemon_sink) = collector::<Frame>();
    let mut options = daemon_options(&daemon_key_pair);
    options.events = SecureChannelEvents::new().on_message(daemon_sink);
    let daemon = open_daemon_secure_channel(daemon_end, options);
    let client = open_client(&client_end, client_options(&daemon_key_pair));
    client.send(text("one")).await.unwrap();
    client.send(text("two")).await.unwrap();
    assert!(!client.is_open());
    daemon.await.unwrap();
    settle().await;
    assert_eq!(taken(&daemon_received), [text("one"), text("two")]);
}

#[tokio::test(start_paused = true)]
async fn rejects_an_exact_duplicate_record_and_delivers_nothing_twice() {
    let pair = open_protected_pair().await;
    let captured = capture_first(&pair.client_end);
    pair.client.send(text("once")).await.unwrap();
    settle().await;
    assert_eq!(taken(&pair.daemon_received), [text("once")]);

    pair.daemon_end.deliver(taken(&captured)[0].clone()).await;
    settle().await;
    assert_eq!(taken(&pair.daemon_received), [text("once")]);
    assert!(closed_with(&pair.daemon_end, 1011));
}

#[tokio::test(start_paused = true)]
async fn rejects_a_reflected_record() {
    let pair = open_protected_pair().await;
    let captured = capture_first(&pair.client_end);
    pair.client.send(text("mine")).await.unwrap();
    settle().await;
    pair.client_end.deliver(taken(&captured)[0].clone()).await;
    settle().await;
    assert_eq!(taken(&pair.client_received), []);
    assert!(closed_with(&pair.client_end, 4003));
}

#[tokio::test(start_paused = true)]
async fn closes_the_browser_socket_and_reports_the_close_when_a_record_fails_at_the_client() {
    let (closes, close_sink) = collector::<(u16, String)>();
    let (client_end, daemon_end) = link();
    let daemon_key_pair = generate_key_pair();
    let daemon = open_daemon_secure_channel(daemon_end, daemon_options(&daemon_key_pair));
    let mut options = client_options(&daemon_key_pair);
    options.events = SecureChannelEvents::new()
        .on_close(move |code, reason| close_sink((code, reason.to_owned())));
    let client = open_client(&client_end, options);
    daemon.await.unwrap();
    settle().await;
    client_end
        .deliver(message(bytes_to_base64(b"not a record")))
        .await;
    settle().await;
    assert!(!client.is_open());
    let codes: Vec<u16> = taken(&closes).iter().map(|(code, _)| *code).collect();
    assert_eq!(codes, [4003]);
}

#[tokio::test(start_paused = true)]
async fn rejects_out_of_order_records_and_delivers_nothing_from_them() {
    let pair = open_protected_pair().await;
    let (held, hold) = collector::<TransportMessage>();
    pair.client_end.intercept(move |frame| {
        hold(frame.clone());
        None
    });
    pair.client.send(text("first")).await.unwrap();
    pair.client.send(text("second")).await.unwrap();
    settle().await;
    let held = taken(&held);
    assert_eq!(held.len(), 2);
    pair.daemon_end.deliver(held[1].clone()).await;
    settle().await;
    assert_eq!(taken(&pair.daemon_received), []);
    assert!(closed_with(&pair.daemon_end, 1011));
    pair.daemon_end.deliver(held[0].clone()).await;
    settle().await;
    assert_eq!(taken(&pair.daemon_received), []);
}

#[tokio::test(start_paused = true)]
async fn rejects_a_tampered_record_without_delivering_it() {
    let pair = open_protected_pair().await;
    pair.client_end.intercept(|frame| {
        let mut tampered = wire_bytes(frame).to_vec();
        *tampered.last_mut().unwrap() ^= 0x01;
        Some(message(tampered))
    });
    pair.client.send(bytes(10)).await.unwrap();
    settle().await;
    assert_eq!(taken(&pair.daemon_received), []);
    assert!(closed_with(&pair.daemon_end, 1011));
}

#[tokio::test(start_paused = true)]
async fn closes_on_plaintext_application_traffic() {
    let pair = open_protected_pair().await;
    pair.daemon_end
        .deliver(message(json!({"type": "hello"}).to_string()))
        .await;
    settle().await;
    assert!(closed_with(&pair.daemon_end, 1011));
    assert_eq!(taken(&pair.daemon_received), []);
}

#[tokio::test(start_paused = true)]
async fn answers_an_identical_hello_retry_with_the_identical_ready_and_keeps_counters() {
    let pair = open_protected_pair().await;
    let hello = pair.client_end.sent().into_iter().find(is_hello).unwrap();
    assert_eq!(ready_frames(&pair.daemon_end.sent()).len(), 1);

    pair.daemon_end.deliver(hello).await;
    settle().await;
    let ready = ready_frames(&pair.daemon_end.sent());
    assert_eq!(ready.len(), 2);
    assert_eq!(ready[0], ready[1]);
    assert_eq!(pair.daemon_end.closes(), []);

    pair.client.send(text("still protected")).await.unwrap();
    pair.daemon.send(text("both ways")).await.unwrap();
    settle().await;
    assert_eq!(taken(&pair.daemon_received), [text("still protected")]);
    assert_eq!(taken(&pair.client_received), [text("both ways")]);
}

/// The same hello with one byte of insignificant whitespace added.
fn changed_hello(hello: &TransportMessage) -> TransportMessage {
    let original = wire_text(hello);
    let changed = original.replacen("\"v\":1", "\"v\":1 ", 1);
    assert_ne!(changed, original);
    message(changed)
}

fn closed_for_mismatch(end: &LinkEnd) -> bool {
    end.closes()
        .iter()
        .any(|(code, reason)| *code == 1008 && reason.contains("mismatch"))
}

#[tokio::test(start_paused = true)]
async fn closes_when_a_different_hello_arrives_on_an_open_channel() {
    let pair = open_protected_pair().await;
    let hello = pair.client_end.sent().into_iter().find(is_hello).unwrap();
    pair.daemon_end.deliver(changed_hello(&hello)).await;
    settle().await;
    assert!(closed_for_mismatch(&pair.daemon_end));
}

/// Opens a pair whose daemon is slow to send ready while the relay delivers a
/// second hello, derived from the first by `again`.
async fn open_with_hello_in_flight(
    again: fn(&TransportMessage) -> TransportMessage,
) -> (Arc<LinkEnd>, Channel, Channel) {
    let (client_end, daemon_end) = link();
    let daemon_key_pair = generate_key_pair();
    daemon_end.delay_sends(Duration::from_millis(20));
    let target = daemon_end.clone();
    client_end.intercept(move |frame| {
        if is_hello(frame) {
            target.deliver_later(again(frame));
        }
        Some(frame.clone())
    });
    let daemon = open_daemon_secure_channel(daemon_end.clone(), daemon_options(&daemon_key_pair));
    let client = open_client(&client_end, client_options(&daemon_key_pair));
    let daemon = daemon.await.unwrap();
    settle_ms(80).await;
    (daemon_end, client, daemon)
}

#[tokio::test(start_paused = true)]
async fn answers_an_identical_hello_that_arrives_while_the_ready_send_is_in_flight() {
    let (daemon_end, client, daemon) = open_with_hello_in_flight(Clone::clone).await;
    let ready = ready_frames(&daemon_end.sent());
    assert_eq!(ready.len(), 2);
    assert_eq!(ready[0], ready[1]);
    assert_eq!(daemon_end.closes(), []);
    assert!(client.is_open());
    assert!(daemon.is_open());
}

#[tokio::test(start_paused = true)]
async fn closes_when_a_different_hello_arrives_while_the_ready_send_is_in_flight() {
    let (daemon_end, _client, daemon) = open_with_hello_in_flight(changed_hello).await;
    assert!(closed_for_mismatch(&daemon_end));
    assert!(!daemon.is_open());
}

#[tokio::test(start_paused = true)]
async fn does_not_let_a_recorded_hello_and_records_replay_into_a_fresh_daemon_channel() {
    // Session 1: a legitimate client talks to the daemon; the relay records everything.
    let first = open_protected_pair().await;
    first.client.send(text("secret command")).await.unwrap();
    first.client.send(bytes(4)).await.unwrap();
    settle().await;
    assert_eq!(taken(&first.daemon_received).len(), 2);
    let transcript = first.client_end.sent();
    assert!(transcript.len() >= 3);

    // Session 2: the same daemon key pair, an attacker replays the transcript.
    let (_client_end, daemon_end) = link();
    let (replayed, replay_sink) = collector::<Frame>();
    let mut options = daemon_options(&first.daemon_key_pair);
    options.events = SecureChannelEvents::new().on_message(replay_sink);
    let daemon = open_daemon_secure_channel(daemon_end.clone(), options);
    for frame in transcript {
        drop(daemon_end.deliver(frame));
    }
    let daemon = daemon.await.unwrap();
    settle().await;
    assert_eq!(daemon.security_mode().unwrap(), SecurityMode::Protected);
    assert_eq!(taken(&replayed), []);
    assert!(closed_with(&daemon_end, 1011));
}

// --- negotiation and policy ---

fn rewrite_json(
    frame: &TransportMessage,
    mutate: impl FnOnce(&mut Value),
) -> Option<TransportMessage> {
    let Frame::Text(data) = &frame.data else {
        return Some(frame.clone());
    };
    let mut value: Value = serde_json::from_str(data).unwrap();
    mutate(&mut value);
    Some(message(value.to_string()))
}

#[tokio::test(start_paused = true)]
async fn rejects_a_present_but_invalid_protected_hello_instead_of_falling_back() {
    for protected in [
        json!({"v": 2, "message": "AAAA"}),
        json!({"v": 1, "message": "AAAA"}),
        json!("nope"),
    ] {
        let (client_end, daemon_end) = link();
        let daemon_key_pair = generate_key_pair();
        client_end.intercept(move |frame| {
            rewrite_json(frame, |hello| hello["protected"] = protected.clone())
        });
        let daemon =
            open_daemon_secure_channel(daemon_end.clone(), daemon_options(&daemon_key_pair));
        let _client = open_client(&client_end, client_options(&daemon_key_pair));
        assert!(daemon.await.is_err());
        assert_eq!(daemon_end.sent(), []);
    }
}

#[tokio::test(start_paused = true)]
async fn rejects_a_malformed_protected_ready_instead_of_waiting_for_a_legacy_one() {
    for protected in [
        json!(null),
        json!({}),
        json!({"v": 1, "message": ""}),
        json!({"v": "1", "message": "AAAA"}),
        json!({"v": 1, "message": 7}),
        json!([]),
    ] {
        let (client_end, daemon_end) = link();
        let daemon_key_pair = generate_key_pair();
        let target = client_end.clone();
        daemon_end.intercept(move |frame| {
            // A tampered ready first, then the daemon's genuine legacy-shaped ready.
            target.deliver_later(message(json!({"type": "e2ee_ready"}).to_string()));
            rewrite_json(frame, |ready| ready["protected"] = protected.clone())
        });
        let daemon =
            open_daemon_secure_channel(daemon_end.clone(), daemon_options(&daemon_key_pair));
        let client = open_client(&client_end, client_options(&daemon_key_pair));
        daemon.await.unwrap();
        settle_ms(40).await;
        assert!(client_end
            .closes()
            .iter()
            .any(|(code, reason)| *code == 4002 && reason.contains("malformed")));
        assert!(!client.is_open());
        let error = client.send(text("never")).await.unwrap_err();
        assert_eq!(error.message(), "Channel not open");
    }
}

#[tokio::test(start_paused = true)]
async fn rejects_a_tampered_protected_ready_and_never_retries_legacy() {
    let (client_end, daemon_end) = link();
    let daemon_key_pair = generate_key_pair();
    daemon_end.intercept(|frame| {
        rewrite_json(frame, |ready| {
            let mut msg2 =
                base64_to_bytes(ready["protected"]["message"].as_str().unwrap()).unwrap();
            *msg2.last_mut().unwrap() ^= 0x01;
            ready["protected"]["message"] = json!(bytes_to_base64(&msg2));
        })
    });
    let (errors, error_sink) = collector::<Error>();
    let daemon = open_daemon_secure_channel(daemon_end, daemon_options(&daemon_key_pair));
    let mut options = client_options(&daemon_key_pair);
    options.events = SecureChannelEvents::new().on_error(error_sink);
    let client = open_client(&client_end, options);
    daemon.await.unwrap();
    settle().await;
    assert!(!client.is_open());
    assert!(closed_with(&client_end, 4002));
    assert_eq!(taken(&errors).len(), 1);
    let error = client.send(text("x")).await.unwrap_err();
    assert_eq!(error.message(), "Channel not open");
}

#[tokio::test(start_paused = true)]
async fn rejects_a_ready_that_selects_an_unoffered_parameter() {
    // The daemon cannot do this by itself; a forged msg2 would need the keys.
    let (client_end, daemon_end) = link();
    let daemon_key_pair = generate_key_pair();
    daemon_end.intercept(|frame| {
        rewrite_json(frame, |ready| {
            ready["capabilities"] = json!({"binaryCiphertext": true});
        })
    });
    let daemon = open_daemon_secure_channel(daemon_end, daemon_options(&daemon_key_pair));
    let client = open_client(&client_end, client_options(&daemon_key_pair));
    daemon.await.unwrap();
    settle().await;
    // Unauthenticated outer capabilities are ignored in protected mode.
    assert!(client.is_open());
    assert_eq!(client.security_mode().unwrap(), SecurityMode::Protected);
}

#[tokio::test(start_paused = true)]
async fn stripping_protected_from_the_ready_does_not_downgrade_a_protected_daemon() {
    let (client_end, daemon_end) = link();
    let daemon_key_pair = generate_key_pair();
    daemon_end.intercept(|frame| {
        rewrite_json(frame, |ready| {
            ready.as_object_mut().unwrap().remove("protected");
        })
    });
    let (daemon_received, daemon_sink) = collector::<Frame>();
    let mut options = daemon_options(&daemon_key_pair);
    options.events = SecureChannelEvents::new().on_message(daemon_sink);
    let daemon = open_daemon_secure_channel(daemon_end.clone(), options);
    let client = open_client(&client_end, client_options(&daemon_key_pair));
    daemon.await.unwrap();
    settle().await;
    assert_eq!(client.security_mode().unwrap(), SecurityMode::Legacy);
    client.send(text("legacy record")).await.unwrap();
    settle().await;
    assert_eq!(taken(&daemon_received), []);
    assert!(closed_with(&daemon_end, 1011));
}

#[tokio::test(start_paused = true)]
async fn client_with_a_protected_minimum_refuses_a_legacy_only_daemon() {
    let (client_end, daemon_end) = link();
    let daemon_key_pair = generate_key_pair();
    let (errors, error_sink) = collector::<Error>();
    let daemon = create_daemon_channel(daemon_end, daemon_key_pair.clone(), Default::default());
    let mut options = client_options(&daemon_key_pair);
    options.minimum_mode = SecurityMode::Protected;
    options.events = SecureChannelEvents::new().on_error(error_sink);
    let client = open_client(&client_end, options);
    daemon.await.unwrap();
    settle().await;
    assert!(!client.is_open());
    assert!(client_end
        .closes()
        .iter()
        .any(|(code, reason)| *code == 4002 && reason.contains("legacy")));
    assert_eq!(taken(&errors).len(), 1);
}

#[tokio::test(start_paused = true)]
async fn daemon_with_a_protected_minimum_refuses_a_legacy_only_client() {
    let (client_end, daemon_end) = link();
    let daemon_key_pair = generate_key_pair();
    let mut options = daemon_options(&daemon_key_pair);
    options.minimum_mode = Arc::new(|| SecurityMode::Protected);
    let daemon = open_daemon_secure_channel(daemon_end.clone(), options);
    let _client =
        create_client_channel(client_end, &b64_key(&daemon_key_pair), Default::default()).unwrap();
    let error = daemon.await.err().expect("must be refused");
    let rejected = error.rejected().expect("a policy rejection");
    assert_eq!(rejected.close_code, 1008);
    assert_eq!(
        rejected.close_reason,
        "protected endpoint security required"
    );
    assert_eq!(daemon_end.sent(), []);
}

// --- legacy compatibility ---

#[tokio::test(start_paused = true)]
async fn new_client_against_an_old_daemon_negotiates_legacy_and_exchanges_records() {
    let (client_end, daemon_end) = link();
    let daemon_key_pair = generate_key_pair();
    let (daemon_received, daemon_sink) = collector::<Frame>();
    let (client_received, client_sink) = collector::<Frame>();
    let (opened, open_sink) = collector::<()>();
    let daemon = create_daemon_channel(
        daemon_end,
        daemon_key_pair.clone(),
        EncryptedChannelEvents::new().on_message(daemon_sink),
    );
    let mut options = client_options(&daemon_key_pair);
    options.events = SecureChannelEvents::new()
        .on_open(move || open_sink(()))
        .on_message(client_sink);
    let client = open_client(&client_end, options);
    let daemon = daemon.await.unwrap();
    settle().await;
    assert_eq!(taken(&opened).len(), 1);
    assert_eq!(client.security_mode().unwrap(), SecurityMode::Legacy);
    client.send(text("from new client")).await.unwrap();
    daemon.send("from old daemon").await.unwrap();
    settle().await;
    assert_eq!(taken(&daemon_received), [text("from new client")]);
    assert_eq!(taken(&client_received), [text("from old daemon")]);
}

#[tokio::test(start_paused = true)]
async fn old_client_against_a_new_daemon_negotiates_legacy_and_keeps_legacy_retry_semantics() {
    let (client_end, daemon_end) = link();
    let daemon_key_pair = generate_key_pair();
    let (daemon_received, daemon_sink) = collector::<Frame>();
    let (opened, open_sink) = collector::<()>();
    let mut options = daemon_options(&daemon_key_pair);
    options.events = SecureChannelEvents::new().on_message(daemon_sink);
    let daemon = open_daemon_secure_channel(daemon_end.clone(), options);
    let client = create_client_channel(
        client_end.clone(),
        &b64_key(&daemon_key_pair),
        EncryptedChannelEvents::new().on_open(move || open_sink(())),
    )
    .unwrap();
    let daemon = daemon.await.unwrap();
    settle().await;
    assert_eq!(taken(&opened).len(), 1);
    assert_eq!(daemon.security_mode().unwrap(), SecurityMode::Legacy);
    let hello = client_end.sent().into_iter().find(is_hello).unwrap();
    daemon_end.deliver(hello).await;
    settle().await;
    assert_eq!(daemon_end.closes(), []);
    client.send("legacy still works").await.unwrap();
    settle().await;
    assert_eq!(taken(&daemon_received), [text("legacy still works")]);
}
