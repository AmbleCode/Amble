//! Encrypted channel (relay E2EE, legacy protocol) over a WebSocket-like transport.
//!
//! Performs the X25519 handshake and encrypts/decrypts all messages, for both the
//! daemon and client sides.

use crate::amble_v2_record::equal_bytes;
use crate::base64::{base64_to_bytes, bytes_to_base64, is_js_space, js_trim};
use crate::crypto::{
    decrypt, derive_shared_key, encrypt, export_public_key, generate_key_pair, import_public_key,
    KeyPair, SharedKey,
};
use crate::error::Error;
use crate::transport::{
    delivered, eager, fatal_utf8, Delivery, Frame, SendFuture, Transport, TransportHandler,
    TransportMessage,
};
use futures_util::future::FutureExt;
use serde_json::Value;
use std::future::Future;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;
use tokio::sync::oneshot;
use tokio::task::AbortHandle;
use tokio::time::{interval_at, Instant, MissedTickBehavior};

const HANDSHAKE_RETRY: Duration = Duration::from_millis(1000);
const MAX_PENDING_SENDS: usize = 200;
const REHANDSHAKE_REJECTION_CODE: u16 = 1008;
const REHANDSHAKE_KEY_MISMATCH_CLOSE_REASON: &str = "E2EE re-handshake key mismatch";
const ENCRYPTED_PAYLOAD_OVERHEAD_BYTES: usize = 40;

pub fn base64_encrypted_wire_byte_length(plaintext_bytes: usize) -> usize {
    4 * (plaintext_bytes + ENCRYPTED_PAYLOAD_OVERHEAD_BYTES).div_ceil(3)
}

/// Negative when `wire_bytes` cannot hold even an empty message.
pub fn max_base64_encrypted_plaintext_byte_length(wire_bytes: usize) -> i64 {
    (wire_bytes / 4) as i64 * 3 - ENCRYPTED_PAYLOAD_OVERHEAD_BYTES as i64
}

type OpenFn = Arc<dyn Fn() + Send + Sync>;
type MessageFn = Arc<dyn Fn(Frame) + Send + Sync>;
type CloseFn = Arc<dyn Fn(u16, &str) + Send + Sync>;
type ErrorFn = Arc<dyn Fn(Error) + Send + Sync>;

/// Application callbacks. Shared by both channel kinds.
#[derive(Clone, Default)]
pub struct EncryptedChannelEvents {
    pub onopen: Option<OpenFn>,
    pub onmessage: Option<MessageFn>,
    pub onclose: Option<CloseFn>,
    pub onerror: Option<ErrorFn>,
}

impl EncryptedChannelEvents {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn on_open(mut self, f: impl Fn() + Send + Sync + 'static) -> Self {
        self.onopen = Some(Arc::new(f));
        self
    }

    pub fn on_message(mut self, f: impl Fn(Frame) + Send + Sync + 'static) -> Self {
        self.onmessage = Some(Arc::new(f));
        self
    }

    pub fn on_close(mut self, f: impl Fn(u16, &str) + Send + Sync + 'static) -> Self {
        self.onclose = Some(Arc::new(f));
        self
    }

    pub fn on_error(mut self, f: impl Fn(Error) + Send + Sync + 'static) -> Self {
        self.onerror = Some(Arc::new(f));
        self
    }

    pub(crate) fn open(&self) {
        if let Some(f) = &self.onopen {
            f();
        }
    }

    pub(crate) fn message(&self, data: Frame) {
        if let Some(f) = &self.onmessage {
            f(data);
        }
    }

    pub(crate) fn closed(&self, code: u16, reason: &str) {
        if let Some(f) = &self.onclose {
            f(code, reason);
        }
    }

    pub(crate) fn error(&self, error: Error) {
        if let Some(f) = &self.onerror {
            f(error);
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ChannelState {
    Connecting,
    Handshaking,
    Open,
    Closed,
}

#[derive(Debug, Clone, Default)]
pub struct EncryptedChannelOptions {
    /// Set on the daemon side so a repeated `e2ee_hello` (a client that missed
    /// `e2ee_ready`) is answered again without changing keys.
    pub daemon_key_pair: Option<KeyPair>,
    pub binary_ciphertext: bool,
}

struct State {
    state: ChannelState,
    binary_ciphertext: bool,
    pending_sends: Vec<Frame>,
    on_open: Vec<OpenFn>,
    on_close: Vec<OpenFn>,
}

/// An encrypted channel. Held by the transport as its handler and by the caller.
pub struct EncryptedChannel {
    transport: Arc<dyn Transport>,
    shared_key: SharedKey,
    events: EncryptedChannelEvents,
    daemon_key_pair: Option<KeyPair>,
    state: Mutex<State>,
}

pub(crate) fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

pub(crate) fn ready_text(binary_ciphertext: bool) -> String {
    if binary_ciphertext {
        r#"{"type":"e2ee_ready","capabilities":{"binaryCiphertext":true}}"#.to_owned()
    } else {
        r#"{"type":"e2ee_ready"}"#.to_owned()
    }
}

pub(crate) fn valid_capabilities(message: &Value) -> bool {
    match message.get("capabilities") {
        None => true,
        Some(Value::Object(capabilities)) => capabilities
            .get("binaryCiphertext")
            .is_none_or(Value::is_boolean),
        Some(_) => false,
    }
}

/// Returns the client's key if `value` is a well-formed hello.
fn hello_key(value: &Value) -> Option<&str> {
    let key = value.get("key")?.as_str()?;
    (value.get("type")? == "e2ee_hello" && !js_trim(key).is_empty() && valid_capabilities(value))
        .then_some(key)
}

fn is_ready(value: &Value) -> bool {
    value.get("type").is_some_and(|t| t == "e2ee_ready") && valid_capabilities(value)
}

pub(crate) fn supports_binary_ciphertext(value: &Value) -> bool {
    value.pointer("/capabilities/binaryCiphertext") == Some(&Value::Bool(true))
}

fn invalid_hello(raw: &str, parsed: Option<&Value>) -> Error {
    let record = parsed.and_then(Value::as_object);
    let received_type = match record.and_then(|r| r.get("type")) {
        Some(Value::String(t)) => t.as_str(),
        None => "undefined",
        Some(Value::Bool(_)) => "boolean",
        Some(Value::Number(_)) => "number",
        Some(_) => "object",
    };
    let has_key = record
        .and_then(|r| r.get("key"))
        .and_then(Value::as_str)
        .is_some_and(|k| !js_trim(k).is_empty());
    Error::new(format!(
        "Invalid hello message (receivedType={received_type}, hasKey={has_key}, preview={})",
        preview_text(raw)
    ))
}

/// Collapses whitespace, then quotes the start of the result.
pub(crate) fn preview_text(raw: &str) -> String {
    let compact = raw
        .split(is_js_space)
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join(" ");
    preview_json(&compact)
}

/// The first 160 characters as `JSON.stringify` would quote them. Lengths are in
/// UTF-16 units, so the cut can leave half a surrogate pair, which is escaped.
fn preview_json(compact: &str) -> String {
    let units: Vec<u16> = compact.encode_utf16().collect();
    if units.len() <= 160 {
        return Value::from(compact).to_string();
    }
    let (head, half) = match units[..157] {
        [ref head @ .., half @ 0xd800..=0xdbff] => (head, format!("\\u{half:04x}")),
        ref head => (head, String::new()),
    };
    let quoted = Value::from(String::from_utf16_lossy(head)).to_string();
    format!("\"{}{half}...\"", &quoted[1..quoted.len() - 1])
}

/// Creates the initiating (client) side from the daemon's public key (from the QR code),
/// sending `e2ee_hello` every second until the daemon answers.
pub fn create_client_channel(
    transport: Arc<dyn Transport>,
    daemon_public_key_b64: &str,
    events: EncryptedChannelEvents,
) -> Result<Arc<EncryptedChannel>, Error> {
    let key_pair = generate_key_pair();
    let daemon_public_key = import_public_key(daemon_public_key_b64)?;
    let shared_key = derive_shared_key(&key_pair.secret_key, &daemon_public_key)?;

    let channel = EncryptedChannel::new(
        transport.clone(),
        shared_key,
        events.clone(),
        EncryptedChannelOptions::default(),
    );

    let hello = format!(
        r#"{{"type":"e2ee_hello","key":{},"capabilities":{{"binaryCiphertext":true}}}}"#,
        Value::String(export_public_key(&key_pair.public_key)?)
    );
    let send_hello = move || {
        let sending = transport.send(Frame::Text(hello.clone()));
        let events = events.clone();
        drop(eager(async move {
            if let Err(error) = sending.await {
                events.error(error);
            }
        }));
    };

    let retry: Arc<Mutex<Option<AbortHandle>>> = Arc::default();
    let clear_retry = {
        let retry = retry.clone();
        move || {
            if let Some(task) = lock(&retry).take() {
                task.abort();
            }
        }
    };
    channel.on_transition_to_open(clear_retry.clone());
    channel.on_close(clear_retry);

    send_hello();
    let mut ticks = interval_at(Instant::now() + HANDSHAKE_RETRY, HANDSHAKE_RETRY);
    ticks.set_missed_tick_behavior(MissedTickBehavior::Delay);
    let retrying = channel.clone();
    let task = tokio::spawn(async move {
        loop {
            ticks.tick().await;
            if retrying.is_open() {
                break;
            }
            send_hello();
        }
    });
    *lock(&retry) = Some(task.abort_handle());

    Ok(channel)
}

type Outcome = Result<Arc<EncryptedChannel>, Error>;

enum Stage {
    /// Waiting for the hello.
    Hello,
    /// Sending `e2ee_ready`; later frames wait.
    Buffering(Vec<TransportMessage>),
    Done(Arc<EncryptedChannel>),
}

struct DaemonHandshake {
    transport: Arc<dyn Transport>,
    key_pair: KeyPair,
    events: EncryptedChannelEvents,
    stage: Mutex<Stage>,
    result: Mutex<Option<oneshot::Sender<Outcome>>>,
}

/// Creates the responding (daemon) side, which waits for the client's `e2ee_hello`.
///
/// The transport handler is installed before this returns; the future resolves
/// once the channel is open.
pub fn create_daemon_channel(
    transport: Arc<dyn Transport>,
    daemon_key_pair: KeyPair,
    events: EncryptedChannelEvents,
) -> impl Future<Output = Result<Arc<EncryptedChannel>, Error>> + Send {
    let (tx, rx) = oneshot::channel();
    transport.set_handler(Arc::new(DaemonHandshake {
        transport: transport.clone(),
        key_pair: daemon_key_pair,
        events,
        stage: Mutex::new(Stage::Hello),
        result: Mutex::new(Some(tx)),
    }));
    async move {
        rx.await
            .unwrap_or_else(|_| Err(Error::new("Connection closed during handshake")))
    }
}

impl DaemonHandshake {
    fn settle(&self, outcome: Outcome) {
        if let Some(tx) = lock(&self.result).take() {
            let _ = tx.send(outcome);
        }
    }

    fn channel(&self) -> Option<Arc<EncryptedChannel>> {
        match &*lock(&self.stage) {
            Stage::Done(channel) => Some(channel.clone()),
            _ => None,
        }
    }

    fn accept_hello(&self, message: &TransportMessage) -> Result<(SharedKey, bool), Error> {
        if message.is_binary {
            return Err(invalid_hello("<binary frame>", None));
        }
        let text = message.data.lossy_text();
        let parsed: Value = serde_json::from_str(&text).map_err(|_| invalid_hello(&text, None))?;
        let Some(key) = hello_key(&parsed) else {
            return Err(invalid_hello(&text, Some(&parsed)));
        };
        *lock(&self.stage) = Stage::Buffering(Vec::new());
        let client_public_key = import_public_key(key)?;
        let shared_key = derive_shared_key(&self.key_pair.secret_key, &client_public_key)?;
        Ok((shared_key, supports_binary_ciphertext(&parsed)))
    }

    fn open(&self, shared_key: SharedKey, binary_ciphertext: bool) {
        let channel = EncryptedChannel::detached(
            self.transport.clone(),
            shared_key,
            self.events.clone(),
            EncryptedChannelOptions {
                daemon_key_pair: Some(self.key_pair.clone()),
                binary_ciphertext,
            },
        );
        channel.set_state(ChannelState::Open);
        self.events.open();

        // Deliver what arrived meanwhile, in order, before handing over the transport.
        loop {
            let batch = {
                let mut stage = lock(&self.stage);
                match &mut *stage {
                    Stage::Buffering(buffered) if !buffered.is_empty() => std::mem::take(buffered),
                    _ => {
                        *stage = Stage::Done(channel.clone());
                        break;
                    }
                }
            };
            for message in batch {
                if !is_post_hello_plaintext(&message) {
                    drop(channel.clone().handle_message(message));
                }
            }
        }
        self.transport.set_handler(channel.clone());
        self.settle(Ok(channel));
    }
}

fn is_post_hello_plaintext(message: &TransportMessage) -> bool {
    !message.is_binary
        && serde_json::from_str::<Value>(&message.data.lossy_text())
            .is_ok_and(|v| hello_key(&v).is_some() || is_ready(&v))
}

impl TransportHandler for DaemonHandshake {
    fn handle_message(self: Arc<Self>, message: TransportMessage) -> Delivery {
        {
            let mut stage = lock(&self.stage);
            match &mut *stage {
                Stage::Hello => {}
                Stage::Buffering(buffered) => {
                    buffered.push(message);
                    return delivered();
                }
                Stage::Done(channel) => {
                    let channel = channel.clone();
                    drop(stage);
                    return channel.handle_message(message);
                }
            }
        }
        match self.accept_hello(&message) {
            Ok((shared_key, binary_ciphertext)) => {
                let sending = self
                    .transport
                    .send(Frame::Text(ready_text(binary_ciphertext)));
                eager(async move {
                    match sending.await {
                        Ok(()) => self.open(shared_key, binary_ciphertext),
                        Err(error) => self.settle(Err(error)),
                    }
                })
            }
            Err(error) => {
                self.settle(Err(error));
                delivered()
            }
        }
    }

    fn handle_close(self: Arc<Self>, code: u16, reason: &str) {
        match self.channel() {
            Some(channel) => channel.closed_by_transport(code, reason),
            None => self.settle(Err(Error::new(format!(
                "Connection closed during handshake: {code} {reason}"
            )))),
        }
    }

    fn handle_error(self: Arc<Self>, error: Error) {
        match self.channel() {
            Some(channel) => channel.events.error(error),
            None => self.settle(Err(error)),
        }
    }
}

impl EncryptedChannel {
    /// Wraps `transport` in the handshaking state and installs itself as its handler.
    pub fn new(
        transport: Arc<dyn Transport>,
        shared_key: SharedKey,
        events: EncryptedChannelEvents,
        options: EncryptedChannelOptions,
    ) -> Arc<Self> {
        let channel = Self::detached(transport, shared_key, events, options);
        channel.transport.set_handler(channel.clone());
        channel
    }

    pub(crate) fn detached(
        transport: Arc<dyn Transport>,
        shared_key: SharedKey,
        events: EncryptedChannelEvents,
        options: EncryptedChannelOptions,
    ) -> Arc<Self> {
        Arc::new(Self {
            transport,
            shared_key,
            events,
            daemon_key_pair: options.daemon_key_pair,
            state: Mutex::new(State {
                state: ChannelState::Handshaking,
                binary_ciphertext: options.binary_ciphertext,
                pending_sends: Vec::new(),
                on_open: Vec::new(),
                on_close: Vec::new(),
            }),
        })
    }

    pub fn set_state(&self, state: ChannelState) {
        lock(&self.state).state = state;
    }

    pub fn state(&self) -> ChannelState {
        lock(&self.state).state
    }

    pub fn is_open(&self) -> bool {
        self.state() == ChannelState::Open
    }

    pub fn on_transition_to_open(&self, f: impl Fn() + Send + Sync + 'static) {
        lock(&self.state).on_open.push(Arc::new(f));
    }

    pub fn on_close(&self, f: impl Fn() + Send + Sync + 'static) {
        lock(&self.state).on_close.push(Arc::new(f));
    }

    /// Encrypts and sends. The frame is handed to the transport (or queued while
    /// handshaking) before this returns.
    pub fn send(&self, data: impl Into<Frame>) -> SendFuture {
        let data = data.into();
        let binary_ciphertext = {
            let mut state = lock(&self.state);
            if state.state == ChannelState::Handshaking {
                if state.pending_sends.len() >= MAX_PENDING_SENDS {
                    state.pending_sends.remove(0);
                }
                state.pending_sends.push(data);
                return std::future::ready(Ok(())).boxed();
            }
            if state.state != ChannelState::Open {
                return std::future::ready(Err(Error::new("Channel not open"))).boxed();
            }
            state.binary_ciphertext
        };
        let wire = match &data {
            Frame::Binary(bytes) if binary_ciphertext => {
                Frame::Binary(encrypt(&self.shared_key, bytes))
            }
            // COMPAT(binaryCiphertext): added in v0.2.3, remove base64 binary sends
            // after 2027-01-27.
            Frame::Binary(bytes) => Frame::Text(bytes_to_base64(&encrypt(&self.shared_key, bytes))),
            Frame::Text(text) => {
                Frame::Text(bytes_to_base64(&encrypt(&self.shared_key, text.as_bytes())))
            }
        };
        self.transport.send(wire)
    }

    pub fn outbound_wire_byte_length(&self, data: &Frame) -> usize {
        if matches!(data, Frame::Binary(_)) && lock(&self.state).binary_ciphertext {
            return data.byte_length() + ENCRYPTED_PAYLOAD_OVERHEAD_BYTES;
        }
        base64_encrypted_wire_byte_length(data.byte_length())
    }

    /// Closes with 1000 "Normal closure".
    pub fn close(&self) {
        self.close_with(1000, "Normal closure");
    }

    pub fn close_with(&self, code: u16, reason: &str) {
        self.set_state(ChannelState::Closed);
        self.transport.close(code, reason);
    }

    fn closed_by_transport(&self, code: u16, reason: &str) {
        self.set_state(ChannelState::Closed);
        self.events.closed(code, reason);
        let callbacks = lock(&self.state).on_close.clone();
        for callback in callbacks {
            callback();
        }
    }

    fn handle_handshaking(self: &Arc<Self>, message: &TransportMessage) -> Delivery {
        if message.is_binary {
            return delivered();
        }
        // Non-ready handshake traffic is ignored.
        let Ok(parsed) = serde_json::from_str::<Value>(&message.data.lossy_text()) else {
            return delivered();
        };
        if !is_ready(&parsed) {
            return delivered();
        }
        let callbacks = {
            let mut state = lock(&self.state);
            state.binary_ciphertext = supports_binary_ciphertext(&parsed);
            state.state = ChannelState::Open;
            state.on_open.clone()
        };
        self.events.open();
        for callback in callbacks {
            callback();
        }
        let channel = self.clone();
        eager(async move {
            if let Err(error) = channel.flush_pending_sends().await {
                channel.events.error(error.clone());
                channel.set_state(ChannelState::Closed);
                channel.transport.close(1011, error.message());
            }
        })
    }

    async fn flush_pending_sends(&self) -> Result<(), Error> {
        let pending = {
            let mut state = lock(&self.state);
            if state.state != ChannelState::Open {
                return Ok(());
            }
            std::mem::take(&mut state.pending_sends)
        };
        for item in pending {
            self.send(item).await?;
        }
        Ok(())
    }

    /// Answers a repeated hello. `Err` means the frame should be treated as ciphertext.
    fn handle_rehello(&self, key: &str) -> Result<SendFuture, Error> {
        let done = || std::future::ready(Ok(())).boxed();
        let Some(key_pair) = &self.daemon_key_pair else {
            return Ok(done());
        };
        let client_public_key = import_public_key(key)?;
        let retry_key = derive_shared_key(&key_pair.secret_key, &client_public_key)?;
        if !equal_bytes(retry_key.as_bytes(), self.shared_key.as_bytes()) {
            self.set_state(ChannelState::Closed);
            self.transport.close(
                REHANDSHAKE_REJECTION_CODE,
                REHANDSHAKE_KEY_MISMATCH_CLOSE_REASON,
            );
            return Ok(done());
        }
        let binary_ciphertext = lock(&self.state).binary_ciphertext;
        Ok(self
            .transport
            .send(Frame::Text(ready_text(binary_ciphertext))))
    }

    fn handle_open(self: &Arc<Self>, message: TransportMessage) -> Delivery {
        // Handle (or ignore) any stray plaintext handshake traffic.
        if !message.is_binary {
            let text = message.data.lossy_text().into_owned();
            // Unparseable text falls through to ciphertext decoding.
            let parsed = js_trim(&text)
                .starts_with('{')
                .then(|| serde_json::from_str::<Value>(&text).ok())
                .flatten();
            if let Some(parsed) = parsed {
                if let Some(key) = hello_key(&parsed) {
                    // As in TypeScript, a failed re-hello also falls through.
                    if let Ok(sending) = self.handle_rehello(key) {
                        let channel = self.clone();
                        return eager(async move {
                            if sending.await.is_err() {
                                channel.handle_ciphertext(&message);
                            }
                        });
                    }
                } else if is_ready(&parsed) {
                    return delivered();
                } else {
                    self.fail_frame(&Error::new("Received plaintext frame on encrypted channel"));
                    return delivered();
                }
            }
        }
        self.handle_ciphertext(&message);
        delivered()
    }

    fn handle_ciphertext(&self, message: &TransportMessage) {
        match self.open_frame(message) {
            Ok(plaintext) => self.events.message(plaintext),
            Err(error) => self.fail_frame(&error),
        }
    }

    /// Decryption and protocol errors are fatal, so the peer reconnects and re-handshakes.
    fn fail_frame(&self, error: &Error) {
        self.transport.close(1011, error.message());
    }

    fn open_frame(&self, message: &TransportMessage) -> Result<Frame, Error> {
        let binary_ciphertext = lock(&self.state).binary_ciphertext;
        let decode_text = || base64_to_bytes(&message.data.lossy_text());
        let raw = || match &message.data {
            Frame::Binary(bytes) => Ok(bytes.clone()),
            Frame::Text(_) => Err(Error::new("Binary WebSocket frame did not contain bytes")),
        };
        // `Some` is the negotiated frame kind; `None` is the legacy mode, which infers it.
        let (ciphertext, is_binary) = if binary_ciphertext {
            if message.is_binary {
                (raw()?, Some(true))
            } else {
                (decode_text()?, Some(false))
            }
        } else if !message.is_binary {
            // COMPAT(binaryCiphertext): added in v0.2.3, remove legacy base64-only
            // receive mode after 2027-01-27.
            (decode_text()?, None)
        } else {
            // Older transport adapters could lose the opcode: base64 first.
            (decode_text().or_else(|_| raw())?, None)
        };
        let plaintext = decrypt(&self.shared_key, &ciphertext)?;
        Ok(match is_binary {
            Some(true) => Frame::Binary(plaintext),
            Some(false) => Frame::Text(fatal_utf8(&plaintext)?),
            None => match fatal_utf8(&plaintext) {
                Ok(text) => Frame::Text(text),
                Err(_) => Frame::Binary(plaintext),
            },
        })
    }
}

impl TransportHandler for EncryptedChannel {
    fn handle_message(self: Arc<Self>, message: TransportMessage) -> Delivery {
        match self.state() {
            ChannelState::Handshaking => self.handle_handshaking(&message),
            ChannelState::Open => self.handle_open(message),
            ChannelState::Connecting | ChannelState::Closed => delivered(),
        }
    }

    fn handle_close(self: Arc<Self>, code: u16, reason: &str) {
        self.closed_by_transport(code, reason);
    }

    fn handle_error(self: Arc<Self>, error: Error) {
        self.events.error(error);
    }
}
