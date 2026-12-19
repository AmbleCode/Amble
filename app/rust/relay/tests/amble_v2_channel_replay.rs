//! Ports `amble-v2-channel.replay.test.ts`: real encryption with deterministic
//! in-memory delivery.

use amble_relay::crypto::{export_public_key, generate_key_pair};
use amble_relay::*;
use std::collections::VecDeque;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

#[derive(Default)]
struct Wire {
    captured: Mutex<Vec<Frame>>,
    pending: Mutex<VecDeque<(usize, Frame)>>,
    closed: Mutex<bool>,
    handlers: [Mutex<Option<Arc<dyn TransportHandler>>>; 2],
}

const DAEMON: usize = 0;
const CLIENT: usize = 1;

struct End {
    wire: Arc<Wire>,
    side: usize,
}

impl Wire {
    fn end(self: &Arc<Self>, side: usize) -> Arc<End> {
        Arc::new(End {
            wire: self.clone(),
            side,
        })
    }

    fn handler(&self, side: usize) -> Option<Arc<dyn TransportHandler>> {
        self.handlers[side].lock().unwrap().clone()
    }

    fn close(&self) {
        if std::mem::replace(&mut *self.closed.lock().unwrap(), true) {
            return;
        }
        for side in [CLIENT, DAEMON] {
            if let Some(handler) = self.handler(side) {
                handler.handle_close(1000, "fixture closed");
            }
        }
    }

    fn replay(&self, frames: &[Frame]) {
        let mut pending = self.pending.lock().unwrap();
        pending.extend(frames.iter().map(|data| (DAEMON, data.clone())));
    }

    async fn flush(&self) {
        let mut delivered = 0;
        loop {
            // Let queued writes reach the fixture before deciding it is empty.
            tokio::time::sleep(Duration::from_millis(1)).await;
            let next = self.pending.lock().unwrap().pop_front();
            let Some((target, data)) = next else { break };
            if *self.closed.lock().unwrap() {
                break;
            }
            delivered += 1;
            assert!(delivered <= 100, "fixture delivery exceeded bound");
            if let Some(handler) = self.handler(target) {
                let is_binary = matches!(data, Frame::Binary(_));
                let message = TransportMessage { data, is_binary };
                handler.handle_message(message).await;
            }
        }
    }
}

impl Transport for End {
    fn send(&self, data: Frame) -> SendFuture {
        if self.side == CLIENT {
            self.wire.captured.lock().unwrap().push(data.clone());
        }
        let target = 1 - self.side;
        self.wire.pending.lock().unwrap().push_back((target, data));
        Box::pin(std::future::ready(Ok(())))
    }

    fn close(&self, _code: u16, _reason: &str) {
        self.wire.close();
    }

    fn set_handler(&self, handler: Arc<dyn TransportHandler>) {
        *self.wire.handlers[self.side].lock().unwrap() = Some(handler);
    }
}

fn counter() -> (Arc<AtomicUsize>, EncryptedChannelEvents) {
    let count: Arc<AtomicUsize> = Arc::default();
    let sink = count.clone();
    let events = EncryptedChannelEvents::new().on_message(move |_| {
        sink.fetch_add(1, Ordering::SeqCst);
    });
    (count, events)
}

async fn admitted(
    key: &KeyPair,
    events: EncryptedChannelEvents,
) -> (Arc<Wire>, Arc<AmbleV2Channel>) {
    let wire: Arc<Wire> = Arc::default();
    let daemon = create_amble_v2_daemon_channel(wire.end(DAEMON), key.clone(), events);
    let client = create_amble_v2_client_channel(
        wire.end(CLIENT),
        &export_public_key(&key.public_key).unwrap(),
        Default::default(),
    )
    .unwrap();
    wire.flush().await;
    daemon.await.unwrap();
    (wire, client)
}

#[tokio::test(start_paused = true)]
async fn duplicate_encrypted_application_write_on_one_channel_is_never_dispatched_twice() {
    let (mutations, events) = counter();
    let (wire, sender) = admitted(&generate_key_pair(), events).await;
    let start = wire.captured.lock().unwrap().len();
    sender.send(b"increment".to_vec()).await.unwrap();
    wire.flush().await;
    assert_eq!(mutations.load(Ordering::SeqCst), 1);
    let replayed = wire.captured.lock().unwrap()[start..].to_vec();
    assert_eq!(replayed.len(), 1);
    wire.replay(&replayed);
    wire.flush().await;
    assert_eq!(mutations.load(Ordering::SeqCst), 1);
    wire.close();
}

#[tokio::test(start_paused = true)]
async fn captured_hello_and_writes_cannot_authorize_mutations_on_a_fresh_daemon_channel() {
    let key = generate_key_pair();
    let (mutations, events) = counter();
    let (original, sender) = admitted(&key, events.clone()).await;
    sender.send(b"increment".to_vec()).await.unwrap();
    original.flush().await;
    assert_eq!(mutations.load(Ordering::SeqCst), 1);
    let capture = original.captured.lock().unwrap().clone();
    original.close();

    let attacker: Arc<Wire> = Arc::default();
    // An unsuccessful replay may leave the new handshake pending until transport close.
    let pending = create_amble_v2_daemon_channel(attacker.end(DAEMON), key, events);
    tokio::spawn(pending);
    attacker.replay(&capture);
    attacker.flush().await;
    assert_eq!(mutations.load(Ordering::SeqCst), 1);
    attacker.close();
}
