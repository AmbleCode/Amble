//! In-memory transports standing in for the TypeScript tests' mocks.
#![allow(dead_code)]

use amble_relay::{
    Delivery, Error, Frame, SendFuture, Transport, TransportHandler, TransportMessage,
};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::sync::mpsc;

type SendFn = Box<dyn FnMut(Frame) -> SendFuture + Send>;

pub struct MockTransport {
    handler: Mutex<Option<Arc<dyn TransportHandler>>>,
    send: Mutex<SendFn>,
    sent: Mutex<Vec<Frame>>,
    closes: Mutex<Vec<(u16, String)>>,
}

pub fn ok() -> SendFuture {
    Box::pin(std::future::ready(Ok(())))
}

pub fn fail(message: &str) -> SendFuture {
    Box::pin(std::future::ready(Err(Error::new(message))))
}

impl MockTransport {
    pub fn new() -> Arc<Self> {
        Self::with_send(|_| ok())
    }

    pub fn with_send(send: impl FnMut(Frame) -> SendFuture + Send + 'static) -> Arc<Self> {
        Arc::new(Self {
            handler: Mutex::new(None),
            send: Mutex::new(Box::new(send)),
            sent: Mutex::default(),
            closes: Mutex::default(),
        })
    }

    /// Two connected transports with deferred, ordered delivery.
    pub fn pair() -> (Arc<Self>, Arc<Self>) {
        let (to_first, first_inbox) = mpsc::unbounded_channel();
        let (to_second, second_inbox) = mpsc::unbounded_channel();
        let forward = |queue: mpsc::UnboundedSender<Frame>| {
            Self::with_send(move |data| {
                let _ = queue.send(data);
                ok()
            })
        };
        let first = forward(to_second);
        let second = forward(to_first);
        for (target, mut inbox) in [(first.clone(), first_inbox), (second.clone(), second_inbox)] {
            tokio::spawn(async move {
                while let Some(data) = inbox.recv().await {
                    let is_binary = matches!(data, Frame::Binary(_));
                    drop(target.deliver(data, is_binary));
                }
            });
        }
        (first, second)
    }

    fn handler(&self) -> Option<Arc<dyn TransportHandler>> {
        self.handler.lock().unwrap().clone()
    }

    pub fn deliver(&self, data: impl Into<Frame>, is_binary: bool) -> Delivery {
        let message = TransportMessage {
            data: data.into(),
            is_binary,
        };
        match self.handler() {
            Some(handler) => handler.handle_message(message),
            None => Box::pin(std::future::ready(())),
        }
    }

    pub fn peer_closed(&self, code: u16, reason: &str) {
        if let Some(handler) = self.handler() {
            handler.handle_close(code, reason);
        }
    }

    pub fn sent(&self) -> Vec<Frame> {
        self.sent.lock().unwrap().clone()
    }

    pub fn clear_sent(&self) {
        self.sent.lock().unwrap().clear();
    }

    pub fn closes(&self) -> Vec<(u16, String)> {
        self.closes.lock().unwrap().clone()
    }
}

impl Transport for MockTransport {
    fn send(&self, data: Frame) -> SendFuture {
        self.sent.lock().unwrap().push(data.clone());
        (self.send.lock().unwrap())(data)
    }

    fn close(&self, code: u16, reason: &str) {
        self.closes.lock().unwrap().push((code, reason.to_owned()));
    }

    fn set_handler(&self, handler: Arc<dyn TransportHandler>) {
        *self.handler.lock().unwrap() = Some(handler);
    }
}

/// Lets deferred deliveries finish. Tests run with a paused clock, so this is instant.
pub async fn settle() {
    tokio::time::sleep(Duration::from_millis(50)).await;
}

pub fn text(frame: &Frame) -> &str {
    match frame {
        Frame::Text(text) => text,
        Frame::Binary(_) => panic!("expected a text frame"),
    }
}

/// Collects values delivered to a callback.
pub fn collector<T: Send + 'static>() -> (Arc<Mutex<Vec<T>>>, impl Fn(T) + Send + Sync + 'static) {
    let values: Arc<Mutex<Vec<T>>> = Arc::default();
    let sink = values.clone();
    (values, move |value| sink.lock().unwrap().push(value))
}
