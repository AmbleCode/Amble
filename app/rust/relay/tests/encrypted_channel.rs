//! Ports `encrypted-channel.test.ts` and `dist-handshake-parity.test.ts`.

mod common;

use amble_relay::base64::bytes_to_base64;
use amble_relay::crypto::*;
use amble_relay::*;
use common::{collector, fail, ok, settle, text, MockTransport};
use serde_json::{json, Value};
use std::sync::{Arc, Mutex};
use std::time::Duration;

struct Connected {
    daemon_transport: Arc<MockTransport>,
    client_transport: Arc<MockTransport>,
    daemon: Arc<EncryptedChannel>,
    client: Arc<EncryptedChannel>,
    daemon_messages: Arc<Mutex<Vec<Frame>>>,
    client_messages: Arc<Mutex<Vec<Frame>>>,
}

async fn connect() -> Connected {
    let (daemon_transport, client_transport) = MockTransport::pair();
    let key_pair = generate_key_pair();
    let public_key = export_public_key(&key_pair.public_key).unwrap();
    let (daemon_messages, daemon_sink) = collector::<Frame>();
    let (client_messages, client_sink) = collector::<Frame>();
    let (opened, open_sink) = collector::<()>();

    let daemon = create_daemon_channel(
        daemon_transport.clone(),
        key_pair,
        EncryptedChannelEvents::new().on_message(daemon_sink),
    );
    let client = create_client_channel(
        client_transport.clone(),
        &public_key,
        EncryptedChannelEvents::new()
            .on_message(client_sink)
            .on_open(move || open_sink(())),
    )
    .unwrap();
    let daemon = daemon.await.unwrap();
    settle().await;
    assert_eq!(opened.lock().unwrap().len(), 1);
    Connected {
        daemon_transport,
        client_transport,
        daemon,
        client,
        daemon_messages,
        client_messages,
    }
}

fn daemon_public_key() -> String {
    export_public_key(&generate_key_pair().public_key).unwrap()
}

fn hello_for(pair: &KeyPair) -> String {
    let key = export_public_key(&pair.public_key).unwrap();
    json!({"type": "e2ee_hello", "key": key}).to_string()
}

fn messages_of(errors: &Arc<Mutex<Vec<Error>>>) -> Vec<String> {
    let errors = errors.lock().unwrap();
    errors.iter().map(|e| e.message().to_owned()).collect()
}

#[tokio::test(start_paused = true)]
async fn rejects_the_daemon_handshake_when_the_ready_frame_fails_to_send() {
    let transport = MockTransport::with_send(|_| fail("ready send failed"));
    let channel = create_daemon_channel(transport.clone(), generate_key_pair(), Default::default());
    let hello = hello_for(&generate_key_pair());
    transport.deliver(hello, false).await;
    let error = channel.await.err().expect("handshake must fail");
    assert_eq!(error.message(), "ready send failed");
}

#[tokio::test(start_paused = true)]
async fn waits_for_transport_send_completion() {
    let (release, wait) = tokio::sync::oneshot::channel::<()>();
    let mut wait = Some(wait);
    let transport = MockTransport::with_send(move |_| {
        let wait = wait.take().unwrap();
        Box::pin(async move {
            wait.await.unwrap();
            Ok(())
        })
    });
    let first = generate_key_pair();
    let second = generate_key_pair();
    let channel = EncryptedChannel::new(
        transport,
        derive_shared_key(&first.secret_key, &second.public_key).unwrap(),
        Default::default(),
        EncryptedChannelOptions {
            binary_ciphertext: true,
            ..Default::default()
        },
    );
    channel.set_state(ChannelState::Open);

    let sending = tokio::spawn(channel.send(vec![1, 2, 3]));
    settle().await;
    assert!(!sending.is_finished());

    release.send(()).unwrap();
    sending.await.unwrap().unwrap();
}

#[tokio::test(start_paused = true)]
async fn establishes_encrypted_channel_between_daemon_and_client() {
    let connected = connect().await;
    assert!(connected.client.is_open());
    assert!(connected.daemon.is_open());
}

#[tokio::test(start_paused = true)]
async fn exchanges_encrypted_messages_bidirectionally() {
    let c = connect().await;
    c.client.send("Hello from client").await.unwrap();
    c.daemon.send("Hello from daemon").await.unwrap();
    c.client.send("Second message from client").await.unwrap();
    settle().await;
    let expected = ["Hello from client", "Second message from client"].map(Frame::from);
    assert_eq!(*c.daemon_messages.lock().unwrap(), expected);
    let expected = [Frame::from("Hello from daemon")];
    assert_eq!(*c.client_messages.lock().unwrap(), expected);
}

#[tokio::test(start_paused = true)]
async fn encrypted_messages_are_opaque_to_transport() {
    let c = connect().await;
    c.client_transport.clear_sent();
    let plaintext = "Secret message";
    c.client.send(plaintext).await.unwrap();
    let sent = c.client_transport.sent();
    assert_eq!(sent.len(), 1);
    let data = text(&sent[0]);
    assert!(!data.contains(plaintext));
    assert!(data.len() > plaintext.len() + 20);
}

#[tokio::test(start_paused = true)]
async fn does_not_throw_uncaught_when_handshake_hello_retry_send_fails() {
    let mut attempts = 0;
    let transport = MockTransport::with_send(move |_| {
        attempts += 1;
        if attempts >= 2 {
            fail("WebSocket not open (readyState=2)")
        } else {
            ok()
        }
    });
    let (errors, on_error) = collector::<Error>();
    let _channel = create_client_channel(
        transport.clone(),
        &daemon_public_key(),
        EncryptedChannelEvents::new().on_error(on_error),
    )
    .unwrap();

    tokio::time::sleep(Duration::from_millis(1001)).await;

    let messages = messages_of(&errors);
    assert_eq!(messages.len(), 1);
    assert!(messages[0].contains("WebSocket not open"));

    // Closing the transport stops the retry timer.
    transport.peer_closed(1000, "closed");
    tokio::time::sleep(Duration::from_millis(5000)).await;
    assert_eq!(transport.sent().len(), 2);
}

#[tokio::test(start_paused = true)]
async fn reports_rejected_handshake_hello_sends() {
    let transport = MockTransport::with_send(|_| fail("hello send failed"));
    let (errors, on_error) = collector::<Error>();
    let _channel = create_client_channel(
        transport.clone(),
        &daemon_public_key(),
        EncryptedChannelEvents::new().on_error(on_error),
    )
    .unwrap();
    tokio::task::yield_now().await;
    assert_eq!(messages_of(&errors), ["hello send failed"]);
    transport.peer_closed(1000, "closed");
}

#[tokio::test(start_paused = true)]
async fn reports_rejected_sends_while_flushing_the_handshake_backlog() {
    let mut attempts = 0;
    let transport = MockTransport::with_send(move |_| {
        attempts += 1;
        if attempts == 1 {
            ok()
        } else {
            fail("backlog send failed")
        }
    });
    let (errors, on_error) = collector::<Error>();
    let channel = create_client_channel(
        transport.clone(),
        &daemon_public_key(),
        EncryptedChannelEvents::new().on_error(on_error),
    )
    .unwrap();
    channel.send(vec![0; 8]).await.unwrap();

    let ready = r#"{"type":"e2ee_ready","capabilities":{"binaryCiphertext":true}}"#;
    drop(transport.deliver(ready, false));
    settle().await;

    assert_eq!(messages_of(&errors), ["backlog send failed"]);
    let close = (1011, "backlog send failed".to_owned());
    assert!(transport.closes().contains(&close));
}

#[tokio::test(start_paused = true)]
async fn fails_handshake_on_invalid_hello() {
    let (daemon_transport, _client_transport) = MockTransport::pair();
    let channel = create_daemon_channel(
        daemon_transport.clone(),
        generate_key_pair(),
        Default::default(),
    );
    let hello = r#"{"type":"invalid"}"#;
    daemon_transport.deliver(hello, false).await;
    let error = channel.await.err().expect("handshake must fail");
    assert!(error.message().contains("Invalid hello message"));
}

#[tokio::test(start_paused = true)]
async fn accepts_duplicate_hello_from_the_same_client_without_re_keying() {
    let c = connect().await;
    let first_hello = c
        .client_transport
        .sent()
        .into_iter()
        .find(|f| text(f).contains(r#""type":"e2ee_hello""#))
        .expect("client sent a hello");

    drop(c.daemon_transport.deliver(first_hello, false));
    settle().await;
    assert!(c.daemon_transport.closes().is_empty());

    let message = "still encrypted with original key";
    c.client.send(message).await.unwrap();
    settle().await;
    assert_eq!(*c.daemon_messages.lock().unwrap(), [Frame::from(message)]);
}

#[tokio::test(start_paused = true)]
async fn closes_an_open_daemon_channel_when_a_different_client_key_sends_hello() {
    let c = connect().await;
    let attacker_hello = hello_for(&generate_key_pair());
    drop(c.daemon_transport.deliver(attacker_hello, false));
    settle().await;
    let close = (1008, "E2EE re-handshake key mismatch".to_owned());
    assert!(c.daemon_transport.closes().contains(&close));
}

#[tokio::test(start_paused = true)]
async fn preserves_ascii_only_binary_frames_in_negotiated_mode() {
    let c = connect().await;
    let binary = b"ASCII terminal output".to_vec();
    c.client_transport.clear_sent();
    c.client.send(binary.clone()).await.unwrap();
    settle().await;

    match &c.client_transport.sent()[0] {
        Frame::Binary(ciphertext) => assert_eq!(ciphertext.len(), binary.len() + 40),
        Frame::Text(_) => panic!("expected a binary frame"),
    }
    assert_eq!(c.daemon_messages.lock().unwrap()[0], Frame::Binary(binary));
}

#[tokio::test(start_paused = true)]
async fn keeps_negotiated_text_as_base64_text_frames() {
    let c = connect().await;
    c.client_transport.clear_sent();
    c.client.send("text payload").await.unwrap();
    settle().await;
    assert!(matches!(c.client_transport.sent()[0], Frame::Text(_)));
    let expected = [Frame::from("text payload")];
    assert_eq!(*c.daemon_messages.lock().unwrap(), expected);
}

#[tokio::test(start_paused = true)]
async fn new_client_stays_base64_only_when_an_old_daemon_does_not_accept_the_capability() {
    let transport = MockTransport::new();
    let (opened, open_sink) = collector::<()>();
    let channel = create_client_channel(
        transport.clone(),
        &daemon_public_key(),
        EncryptedChannelEvents::new().on_open(move || open_sink(())),
    )
    .unwrap();

    let hello: Value = serde_json::from_str(text(&transport.sent()[0])).unwrap();
    assert_eq!(hello["capabilities"], json!({"binaryCiphertext": true}));
    let ready = r#"{"type":"e2ee_ready"}"#;
    transport.deliver(ready, false).await;
    assert_eq!(opened.lock().unwrap().len(), 1);

    transport.clear_sent();
    channel.send(b"legacy binary".to_vec()).await.unwrap();
    assert!(matches!(transport.sent()[0], Frame::Text(_)));
}

#[tokio::test(start_paused = true)]
async fn new_daemon_stays_base64_only_for_an_old_client_and_drains_pipelined_traffic() {
    let daemon_pair = generate_key_pair();
    let client_pair = generate_key_pair();
    let transport = MockTransport::new();
    let (messages, sink) = collector::<Frame>();
    let channel = create_daemon_channel(
        transport.clone(),
        daemon_pair.clone(),
        EncryptedChannelEvents::new().on_message(sink),
    );
    let exported = export_public_key(&daemon_pair.public_key).unwrap();
    let daemon_public = import_public_key(&exported).unwrap();
    let shared = derive_shared_key(&client_pair.secret_key, &daemon_public).unwrap();
    drop(transport.deliver(hello_for(&client_pair), false));
    let pipelined = bytes_to_base64(&encrypt(&shared, b"pipelined legacy text"));
    drop(transport.deliver(pipelined, false));

    let channel = channel.await.unwrap();
    settle().await;
    let expected = [Frame::from("pipelined legacy text")];
    assert_eq!(*messages.lock().unwrap(), expected);
    let ready: Value = serde_json::from_str(text(&transport.sent()[0])).unwrap();
    assert_eq!(ready, json!({"type": "e2ee_ready"}));

    transport.clear_sent();
    channel.send(vec![1, 2, 3]).await.unwrap();
    assert!(matches!(transport.sent()[0], Frame::Text(_)));
}

/// `dist-handshake-parity.test.ts` greps the built JavaScript; here the frames that
/// are actually sent are checked.
#[tokio::test(start_paused = true)]
async fn keeps_handshake_message_types_on_the_current_protocol() {
    let c = connect().await;
    let hello: Value = serde_json::from_str(text(&c.client_transport.sent()[0])).unwrap();
    let ready: Value = serde_json::from_str(text(&c.daemon_transport.sent()[0])).unwrap();
    assert_eq!(hello["type"], "e2ee_hello");
    assert_eq!(ready["type"], "e2ee_ready");
}
