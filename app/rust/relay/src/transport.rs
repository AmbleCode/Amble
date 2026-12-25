use crate::error::Error;
use futures_util::future::{BoxFuture, FutureExt};
use std::future::Future;
use std::sync::Arc;

/// A WebSocket payload: the TypeScript `string | ArrayBuffer`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Frame {
    Text(String),
    Binary(Vec<u8>),
}

impl Frame {
    /// Length in bytes once encoded (UTF-8 for text).
    pub fn byte_length(&self) -> usize {
        match self {
            Frame::Text(text) => text.len(),
            Frame::Binary(bytes) => bytes.len(),
        }
    }

    /// Non-fatal UTF-8 decoding, like the web `TextDecoder`.
    pub(crate) fn lossy_text(&self) -> std::borrow::Cow<'_, str> {
        match self {
            Frame::Text(text) => text.as_str().into(),
            Frame::Binary(bytes) => String::from_utf8_lossy(strip_bom(bytes)),
        }
    }
}

impl From<&str> for Frame {
    fn from(text: &str) -> Self {
        Frame::Text(text.to_owned())
    }
}

impl From<String> for Frame {
    fn from(text: String) -> Self {
        Frame::Text(text)
    }
}

impl From<Vec<u8>> for Frame {
    fn from(bytes: Vec<u8>) -> Self {
        Frame::Binary(bytes)
    }
}

fn strip_bom(bytes: &[u8]) -> &[u8] {
    bytes.strip_prefix(&[0xef, 0xbb, 0xbf]).unwrap_or(bytes)
}

/// Fatal UTF-8 decoding with the web `TextDecoder`'s byte-order-mark handling.
pub(crate) fn fatal_utf8(bytes: &[u8]) -> Result<String, Error> {
    std::str::from_utf8(strip_bom(bytes))
        .map(str::to_owned)
        .map_err(|_| Error::new("The encoded data was not valid for encoding utf-8"))
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TransportMessage {
    pub data: Frame,
    /// The WebSocket opcode. Kept apart from `data` because some adapters lose it.
    pub is_binary: bool,
}

/// Completion of a send.
pub type SendFuture = BoxFuture<'static, Result<(), Error>>;

/// Completion of an inbound delivery. The work proceeds even if this is never polled.
pub type Delivery = BoxFuture<'static, ()>;

/// A WebSocket-like transport.
///
/// Implementations must:
/// - accept (enqueue) a frame before `send` returns, so call order is wire order;
///   the returned future only reports completion;
/// - deliver inbound events to the latest handler, one at a time and in order;
/// - not hold a lock that `set_handler` needs while calling the handler, because
///   handlers replace themselves (and call `send`/`close`) from inside a callback;
/// - drop the handler after delivering `on_close`, which releases the channel.
pub trait Transport: Send + Sync {
    fn send(&self, data: Frame) -> SendFuture;
    fn close(&self, code: u16, reason: &str);
    fn set_handler(&self, handler: Arc<dyn TransportHandler>);
}

/// The TypeScript `onmessage` / `onclose` / `onerror` slots.
pub trait TransportHandler: Send + Sync {
    fn handle_message(self: Arc<Self>, message: TransportMessage) -> Delivery;
    fn handle_close(self: Arc<Self>, code: u16, reason: &str);
    fn handle_error(self: Arc<Self>, error: Error);
}

pub(crate) fn delivered() -> Delivery {
    std::future::ready(()).boxed()
}

/// Runs `work` now as far as it can go (like a JavaScript async call), spawning the rest.
pub(crate) fn eager(work: impl Future<Output = ()> + Send + 'static) -> Delivery {
    let mut work = Box::pin(work);
    if (&mut work).now_or_never().is_some() {
        return delivered();
    }
    let task = tokio::spawn(work);
    async move {
        let _ = task.await;
    }
    .boxed()
}
