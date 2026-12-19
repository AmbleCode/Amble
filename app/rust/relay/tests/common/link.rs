//! Two transports wired back to back through an optional interceptor per
//! direction, standing in for a relay that may record, drop or rewrite frames.
//! Mirrors `createLink` and `pipe` in the TypeScript tests.
#![allow(dead_code)]

use amble_relay::{
    Clock, Delivery, Frame, SendFuture, Transport, TransportHandler, TransportMessage,
};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::sync::mpsc;

/// A time before the v2 retirement date, and the first instant of it.
pub const BEFORE_RETIREMENT_MS: i64 = 1_797_600_000_000;
pub const RETIREMENT_MS: i64 = 1_798_156_800_000;

pub fn at(now_ms: i64) -> Clock {
    Arc::new(move || now_ms)
}

/// Lets deferred deliveries finish. Tests run with a paused clock, so this is instant.
pub async fn settle_ms(ms: u64) {
    tokio::time::sleep(Duration::from_millis(ms)).await;
}

pub async fn settle() {
    settle_ms(30).await;
}

enum Event {
    Message(TransportMessage),
    Close(u16, String),
}

type Interceptor = Box<dyn FnMut(&TransportMessage) -> Option<TransportMessage> + Send>;

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum OnClose {
    /// The daemon mock: only records the call.
    Record,
    /// A browser socket: rejects codes other than 1000 and 3000-4999, otherwise
    /// reports the close to itself.
    Browser,
    /// `pipe`: the other end sees the close.
    Peer,
}

pub struct LinkEnd {
    handler: Mutex<Option<Arc<dyn TransportHandler>>>,
    inbox: mpsc::UnboundedSender<Event>,
    peer: mpsc::UnboundedSender<Event>,
    on_close: OnClose,
    intercept: Arc<Mutex<Option<Interceptor>>>,
    /// Frames this end put on the wire, before interception.
    sent: Arc<Mutex<Vec<TransportMessage>>>,
    send_delay: Mutex<Option<Duration>>,
    closes: Mutex<Vec<(u16, String)>>,
}

fn link_with(first_close: OnClose, second_close: OnClose) -> (Arc<LinkEnd>, Arc<LinkEnd>) {
    let (to_first, first_inbox) = mpsc::unbounded_channel();
    let (to_second, second_inbox) = mpsc::unbounded_channel();
    let end = |inbox, peer, on_close| {
        Arc::new(LinkEnd {
            handler: Mutex::new(None),
            inbox,
            peer,
            on_close,
            intercept: Arc::default(),
            sent: Arc::default(),
            send_delay: Mutex::new(None),
            closes: Mutex::default(),
        })
    };
    let first = end(to_first.clone(), to_second.clone(), first_close);
    let second = end(to_second, to_first, second_close);
    for (target, mut events) in [(first.clone(), first_inbox), (second.clone(), second_inbox)] {
        tokio::spawn(async move {
            while let Some(event) = events.recv().await {
                match event {
                    Event::Message(message) => drop(target.deliver(message)),
                    Event::Close(code, reason) => target.peer_closed(code, &reason),
                }
            }
        });
    }
    (first, second)
}

/// `createLink`: returns (client, daemon).
pub fn link() -> (Arc<LinkEnd>, Arc<LinkEnd>) {
    link_with(OnClose::Browser, OnClose::Record)
}

/// `pipe`: returns (client, daemon).
pub fn pipe() -> (Arc<LinkEnd>, Arc<LinkEnd>) {
    link_with(OnClose::Peer, OnClose::Peer)
}

pub fn message(data: impl Into<Frame>) -> TransportMessage {
    let data = data.into();
    let is_binary = matches!(data, Frame::Binary(_));
    TransportMessage { data, is_binary }
}

impl LinkEnd {
    /// Calls the installed handler, like `transport.onmessage(frame)`.
    pub fn deliver(&self, message: TransportMessage) -> Delivery {
        let handler = self.handler.lock().unwrap().clone();
        match handler {
            Some(handler) => handler.handle_message(message),
            None => Box::pin(std::future::ready(())),
        }
    }

    pub fn deliver_later(self: &Arc<Self>, message: TransportMessage) {
        let target = self.clone();
        tokio::spawn(async move {
            settle_ms(5).await;
            drop(target.deliver(message));
        });
    }

    pub fn peer_closed(&self, code: u16, reason: &str) {
        let handler = self.handler.lock().unwrap().clone();
        if let Some(handler) = handler {
            handler.handle_close(code, reason);
        }
    }

    /// Rewrites (or drops, with `None`) the frames this end sends from now on.
    pub fn intercept(
        &self,
        f: impl FnMut(&TransportMessage) -> Option<TransportMessage> + Send + 'static,
    ) {
        *self.intercept.lock().unwrap() = Some(Box::new(f));
    }

    pub fn delay_sends(&self, delay: Duration) {
        *self.send_delay.lock().unwrap() = Some(delay);
    }

    pub fn sent(&self) -> Vec<TransportMessage> {
        self.sent.lock().unwrap().clone()
    }

    pub fn clear_sent(&self) {
        self.sent.lock().unwrap().clear();
    }

    pub fn closes(&self) -> Vec<(u16, String)> {
        self.closes.lock().unwrap().clone()
    }
}

impl Transport for LinkEnd {
    fn send(&self, data: Frame) -> SendFuture {
        let (sent, intercept, peer) =
            (self.sent.clone(), self.intercept.clone(), self.peer.clone());
        let put = move || {
            let recorded = message(data);
            sent.lock().unwrap().push(recorded.clone());
            let frame = match intercept.lock().unwrap().as_mut() {
                Some(rewrite) => rewrite(&recorded),
                None => Some(recorded),
            };
            if let Some(frame) = frame {
                let _ = peer.send(Event::Message(frame));
            }
        };
        match *self.send_delay.lock().unwrap() {
            Some(delay) => Box::pin(async move {
                tokio::time::sleep(delay).await;
                put();
                Ok(())
            }),
            None => {
                put();
                Box::pin(std::future::ready(Ok(())))
            }
        }
    }

    fn close(&self, code: u16, reason: &str) {
        self.closes.lock().unwrap().push((code, reason.to_owned()));
        let event = Event::Close(code, reason.to_owned());
        match self.on_close {
            OnClose::Record => {}
            OnClose::Browser if code == 1000 || (3000..=4999).contains(&code) => {
                let _ = self.inbox.send(event);
            }
            OnClose::Browser => {}
            OnClose::Peer => {
                let _ = self.peer.send(event);
            }
        }
    }

    fn set_handler(&self, handler: Arc<dyn TransportHandler>) {
        *self.handler.lock().unwrap() = Some(handler);
    }
}
