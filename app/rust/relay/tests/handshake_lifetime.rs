//! Ports `handshake-lifetime.test.ts`.

use amble_relay::*;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

/// A socket whose peer never acknowledges the close handshake.
#[derive(Default)]
struct UnresponsiveTransport {
    handler: Mutex<Option<Arc<dyn TransportHandler>>>,
    sends: AtomicUsize,
    closing: AtomicBool,
}

impl UnresponsiveTransport {
    fn handler(&self) -> Arc<dyn TransportHandler> {
        self.handler.lock().unwrap().clone().expect("a handler")
    }
}

impl Transport for UnresponsiveTransport {
    fn send(&self, _data: Frame) -> SendFuture {
        self.sends.fetch_add(1, Ordering::SeqCst);
        let result = if self.closing.load(Ordering::SeqCst) {
            Err(Error::new("WebSocket not open (readyState=2)"))
        } else {
            Ok(())
        };
        Box::pin(std::future::ready(result))
    }

    fn close(&self, _code: u16, _reason: &str) {
        self.closing.store(true, Ordering::SeqCst);
    }

    fn set_handler(&self, handler: Arc<dyn TransportHandler>) {
        *self.handler.lock().unwrap() = Some(handler);
    }
}

async fn advance(ms: u64) {
    tokio::time::sleep(Duration::from_millis(ms)).await;
    for _ in 0..10 {
        tokio::task::yield_now().await;
    }
}

#[derive(Clone, Copy, PartialEq)]
enum Trigger {
    ClientClose,
    HandshakeRejection,
}

async fn stops_handshake_retries_after(trigger: Trigger) {
    let transport = Arc::new(UnresponsiveTransport::default());
    let errors: Arc<Mutex<Vec<Error>>> = Arc::default();
    let closed = Arc::new(AtomicUsize::new(0));
    let sink = errors.clone();
    let mut options = ClientSecureChannelOptions::new(
        export_public_key(&generate_key_pair().public_key).unwrap(),
    );
    options.minimum_mode = SecurityMode::Protected;
    options.events =
        SecureChannelEvents::new().on_error(move |error| sink.lock().unwrap().push(error));
    let channel = open_client_secure_channel(transport.clone(), options).unwrap();
    let count = closed.clone();
    channel.on_close(Arc::new(move || {
        count.fetch_add(1, Ordering::SeqCst);
    }));

    // The handshake still retries while the connection is wanted.
    advance(2_000).await;
    assert_eq!(transport.sends.load(Ordering::SeqCst), 3);
    if trigger == Trigger::ClientClose {
        channel.close();
    } else {
        let ready = TransportMessage {
            data: r#"{"type":"e2ee_ready"}"#.into(),
            is_binary: false,
        };
        transport.handler().handle_message(ready).await;
    }
    advance(5_000).await;

    assert_eq!(transport.sends.load(Ordering::SeqCst), 3);
    let expected_errors = if trigger == Trigger::ClientClose {
        0
    } else {
        1
    };
    assert_eq!(errors.lock().unwrap().len(), expected_errors);
    assert_eq!(closed.load(Ordering::SeqCst), 1);
    // A late socket acknowledgment does not close the channel a second time.
    transport.handler().handle_close(1000, "Normal closure");
    assert_eq!(closed.load(Ordering::SeqCst), 1);
}

#[tokio::test(start_paused = true)]
async fn stops_handshake_retries_after_client_close_without_a_socket_acknowledgment() {
    stops_handshake_retries_after(Trigger::ClientClose).await;
}

#[tokio::test(start_paused = true)]
async fn stops_handshake_retries_after_handshake_rejection_without_a_socket_acknowledgment() {
    stops_handshake_retries_after(Trigger::HandshakeRejection).await;
}
