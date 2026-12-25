//! Amble relay endpoint protocol v2, kept so previous-release Amble peers still connect.
//!
//! Mandatory v2: no application dispatch before fresh mutual confirmation.

use crate::amble_v2_record::{
    decode_record, encode_record, equal_bytes, Direction, EncryptedRecord, RecordKind,
    MAX_SEQUENCE, RECORD_HEADER_BYTES,
};
pub use crate::amble_v2_record::{
    E2EE_HANDSHAKE_TIMEOUT, E2EE_PROTOCOL_ERROR, E2EE_UPDATE_REQUIRED, E2EE_VERSION,
};
use crate::base64::{base64_to_bytes, bytes_to_base64};
use crate::crypto::{
    derive_shared_key, export_public_key, generate_key_pair, import_public_key,
    random_session_bytes, KeyPair, SharedKey,
};
use crate::e2ee_diagnostics::{e2ee_diagnostic_reason, with_e2ee_diagnostic, E2eeDiagnosticReason};
use crate::encrypted_channel::{lock, EncryptedChannelEvents};
use crate::error::Error;
use crate::transport::{
    delivered, eager, fatal_utf8, Delivery, Frame, SendFuture, Transport, TransportHandler,
    TransportMessage,
};
use futures_util::future::FutureExt;
use serde_json::{json, Map, Value};
use std::future::Future;
use std::sync::{Arc, Mutex, Weak};
use std::time::Duration;
use tokio::sync::{mpsc, oneshot};
use tokio::task::AbortHandle;
use tokio::time::{interval_at, sleep_until, Instant, MissedTickBehavior};

// Matches the relay/diff wire ceiling; preview adapters impose their smaller limits.
const MAX_FRAME_BYTES: usize = 32 * 1024 * 1024;
const MAX_QUEUE_BYTES: usize = 2 * MAX_FRAME_BYTES;
const MAX_QUEUE_FRAMES: usize = 200;
const OVERHEAD: usize = 40 + RECORD_HEADER_BYTES;
const CLOSED_CODE: u16 = 4001;
const UPDATE_REQUIRED_CODE: u16 = 4004;
const HANDSHAKE_DEADLINE: Duration = Duration::from_millis(10_000);
const HELLO_RETRY: Duration = Duration::from_millis(1000);

pub fn amble_v2_base64_wire_byte_length(bytes: usize) -> usize {
    4 * (bytes + OVERHEAD).div_ceil(3)
}

/// Negative when `bytes` cannot hold even an empty message.
pub fn amble_v2_max_plaintext_byte_length(bytes: usize) -> i64 {
    (bytes / 4) as i64 * 3 - OVERHEAD as i64
}

fn protocol_error() -> Error {
    Error::new(E2EE_PROTOCOL_ERROR)
}

fn mismatch() -> Error {
    with_e2ee_diagnostic(protocol_error(), E2eeDiagnosticReason::HandshakeMismatch)
}

/// Only these two codes leave the process; everything else is a protocol error.
fn safe_code(error: &Error) -> &'static str {
    match error.message() {
        E2EE_UPDATE_REQUIRED => E2EE_UPDATE_REQUIRED,
        E2EE_HANDSHAKE_TIMEOUT => E2EE_HANDSHAKE_TIMEOUT,
        _ => E2EE_PROTOCOL_ERROR,
    }
}

fn close_code(code: &str) -> u16 {
    if code == E2EE_UPDATE_REQUIRED {
        UPDATE_REQUIRED_CODE
    } else {
        CLOSED_CODE
    }
}

fn default_reason(code: &str) -> E2eeDiagnosticReason {
    e2ee_diagnostic_reason(&Error::new(code))
}

/// JavaScript string length.
fn utf16_length(text: &str) -> usize {
    text.encode_utf16().count()
}

fn failed_send() -> SendFuture {
    std::future::ready(Err(protocol_error())).boxed()
}

fn written(result: oneshot::Receiver<Result<(), Error>>) -> SendFuture {
    async { result.await.unwrap_or_else(|_| Err(protocol_error())) }.boxed()
}

fn parse_plain(message: &TransportMessage) -> Result<Option<Map<String, Value>>, Error> {
    let Frame::Text(text) = &message.data else {
        return Ok(None);
    };
    if message.is_binary || !text.starts_with('{') {
        return Ok(None);
    }
    if utf16_length(text) > 1024 {
        return Err(protocol_error());
    }
    let mut plain: Map<String, Value> = serde_json::from_str(text).map_err(|_| protocol_error())?;
    // JavaScript has one number type: `2.0` is `2`, and re-serializes as `2`.
    if let Some(version) = plain.get_mut("version") {
        if version.as_f64() == Some(f64::from(E2EE_VERSION)) {
            *version = Value::from(E2EE_VERSION);
        }
    }
    Ok(Some(plain))
}

fn parse_nonce(value: Option<&Value>) -> Result<[u8; 32], Error> {
    let text = value
        .and_then(Value::as_str)
        .filter(|text| utf16_length(text) == 44)
        .ok_or_else(protocol_error)?;
    let bytes: [u8; 32] = base64_to_bytes(text)?
        .try_into()
        .map_err(|_| protocol_error())?;
    if bytes_to_base64(&bytes) != text {
        return Err(protocol_error());
    }
    Ok(bytes)
}

fn serialize(object: &Map<String, Value>) -> String {
    Value::Object(object.clone()).to_string()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Phase {
    Handshaking,
    Open,
    Closed,
}

type Callback = Arc<dyn Fn() + Send + Sync>;

struct State {
    phase: Phase,
    diagnostic_reason: Option<E2eeDiagnosticReason>,
    session: Option<[u8; 32]>,
    receive_sequence: u64,
    send_sequence: u64,
    queued_bytes: usize,
    queued_frames: usize,
    outbound_bytes: usize,
    outbound_frames: usize,
    pending: Vec<Frame>,
    pending_bytes: usize,
    open_callbacks: Vec<Callback>,
    close_callbacks: Vec<Callback>,
    deadline: Option<AbortHandle>,
    retry: Option<AbortHandle>,
}

impl State {
    fn stop_timers(&mut self) {
        for timer in [self.deadline.take(), self.retry.take()]
            .into_iter()
            .flatten()
        {
            timer.abort();
        }
    }
}

struct Inbound {
    channel: Arc<AmbleV2Channel>,
    message: TransportMessage,
    size: usize,
    done: oneshot::Sender<()>,
}

struct Outbound {
    channel: Arc<AmbleV2Channel>,
    data: Frame,
    done: oneshot::Sender<Result<(), Error>>,
}

/// Processes inbound frames one at a time, in arrival order.
async fn read_queue(mut jobs: mpsc::UnboundedReceiver<Inbound>) {
    while let Some(job) = jobs.recv().await {
        let channel = job.channel;
        if let Err(error) = channel.receive(job.message).await {
            channel.fail(safe_code(&error), e2ee_diagnostic_reason(&error));
        }
        {
            let mut state = lock(&channel.state);
            state.queued_bytes -= job.size;
            state.queued_frames -= 1;
        }
        let _ = job.done.send(());
    }
}

/// Writes outbound frames one at a time, in sequence order.
async fn write_queue(mut jobs: mpsc::UnboundedReceiver<Outbound>) {
    while let Some(job) = jobs.recv().await {
        let channel = job.channel;
        let bytes = job.data.byte_length();
        let result = if channel.phase() == Phase::Closed {
            Err(protocol_error())
        } else {
            channel.transport.send(job.data).await
        };
        if result.is_err() {
            channel.fail(E2EE_PROTOCOL_ERROR, E2eeDiagnosticReason::TransportFailure);
        }
        {
            let mut state = lock(&channel.state);
            state.outbound_bytes -= bytes;
            state.outbound_frames -= 1;
        }
        let _ = job.done.send(result);
    }
}

/// An Amble relay v2 channel.
pub struct AmbleV2Channel {
    transport: Arc<dyn Transport>,
    key: SharedKey,
    events: EncryptedChannelEvents,
    role: Direction,
    nonce: [u8; 32],
    hello: String,
    state: Mutex<State>,
    inbound: mpsc::UnboundedSender<Inbound>,
    outbound: mpsc::UnboundedSender<Outbound>,
}

struct Options {
    role: Direction,
    nonce: [u8; 32],
    session: Option<[u8; 32]>,
    hello: String,
}

impl AmbleV2Channel {
    fn new(
        transport: Arc<dyn Transport>,
        key: SharedKey,
        events: EncryptedChannelEvents,
        options: Options,
    ) -> Arc<Self> {
        let (inbound, inbound_jobs) = mpsc::unbounded_channel();
        let (outbound, outbound_jobs) = mpsc::unbounded_channel();
        tokio::spawn(read_queue(inbound_jobs));
        tokio::spawn(write_queue(outbound_jobs));
        let channel = Arc::new(Self {
            transport,
            key,
            events,
            role: options.role,
            nonce: options.nonce,
            hello: options.hello,
            state: Mutex::new(State {
                phase: Phase::Handshaking,
                diagnostic_reason: None,
                session: options.session,
                receive_sequence: 1,
                send_sequence: 1,
                queued_bytes: 0,
                queued_frames: 0,
                outbound_bytes: 0,
                outbound_frames: 0,
                pending: Vec::new(),
                pending_bytes: 0,
                open_callbacks: Vec::new(),
                close_callbacks: Vec::new(),
                deadline: None,
                retry: None,
            }),
            inbound,
            outbound,
        });
        let deadline = Instant::now() + HANDSHAKE_DEADLINE;
        let weak = Arc::downgrade(&channel);
        let timer = tokio::spawn(async move {
            sleep_until(deadline).await;
            if let Some(channel) = weak.upgrade() {
                if channel.phase() == Phase::Handshaking {
                    channel.fail_code(E2EE_HANDSHAKE_TIMEOUT);
                }
            }
        });
        lock(&channel.state).deadline = Some(timer.abort_handle());
        channel.transport.set_handler(channel.clone());
        channel
    }

    fn start(self: &Arc<Self>) {
        if self.role == Direction::Daemon {
            let offering = self.handshake(RecordKind::Offer, self.nonce.to_vec());
            let channel = self.clone();
            drop(eager(async move {
                if offering.await.is_err() {
                    channel.fail_code(E2EE_PROTOCOL_ERROR);
                }
            }));
            return;
        }
        self.send_hello();
        let mut ticks = interval_at(Instant::now() + HELLO_RETRY, HELLO_RETRY);
        ticks.set_missed_tick_behavior(MissedTickBehavior::Delay);
        let weak = Arc::downgrade(self);
        let task = tokio::spawn(async move {
            loop {
                ticks.tick().await;
                let Some(channel) = weak.upgrade() else { break };
                channel.send_hello();
            }
        });
        let mut state = lock(&self.state);
        if state.phase == Phase::Handshaking {
            state.retry = Some(task.abort_handle());
        } else {
            task.abort();
        }
    }

    fn send_hello(self: &Arc<Self>) {
        {
            let state = lock(&self.state);
            if state.phase != Phase::Handshaking || state.session.is_some() {
                return;
            }
        }
        let sending = self.transport.send(Frame::Text(self.hello.clone()));
        let channel = self.clone();
        drop(eager(async move {
            if sending.await.is_err() {
                channel.fail_code(E2EE_PROTOCOL_ERROR);
            }
        }));
    }

    fn phase(&self) -> Phase {
        lock(&self.state).phase
    }

    async fn receive(self: &Arc<Self>, message: TransportMessage) -> Result<(), Error> {
        if self.phase() == Phase::Closed {
            return Ok(());
        }
        let plain = parse_plain(&message)
            .map_err(|e| with_e2ee_diagnostic(e, E2eeDiagnosticReason::MalformedFrame))?;
        if let Some(plain) = plain {
            return self.receive_plain(plain).await;
        }
        let bytes = match message.data {
            Frame::Text(text) => base64_to_bytes(&text)?,
            Frame::Binary(bytes) => bytes,
        };
        if bytes.len() > MAX_FRAME_BYTES {
            return Err(protocol_error());
        }
        let record = decode_record(&self.key, &bytes)?;
        if record.direction == self.role {
            return Err(protocol_error());
        }
        let is_data = matches!(record.kind, RecordKind::Text | RecordKind::Binary);
        if self.phase() == Phase::Handshaking || !is_data {
            return self.receive_handshake(record).await;
        }
        {
            let mut state = lock(&self.state);
            if !state
                .session
                .is_some_and(|session| equal_bytes(&record.session, &session))
                || record.sequence != state.receive_sequence
            {
                return Err(protocol_error());
            }
            state.receive_sequence += 1;
        }
        let data = if record.kind == RecordKind::Text {
            Frame::Text(fatal_utf8(&record.payload)?)
        } else {
            Frame::Binary(record.payload)
        };
        self.events.message(data);
        Ok(())
    }

    async fn receive_plain(self: &Arc<Self>, plain: Map<String, Value>) -> Result<(), Error> {
        let handshaking = self.phase() == Phase::Handshaking;
        let kind = plain.get("type").and_then(Value::as_str);
        if handshaking && kind == Some("e2ee_ready") {
            return Err(Error::new(E2EE_UPDATE_REQUIRED));
        }
        if handshaking
            && kind == Some("e2ee_error")
            && plain.get("code").and_then(Value::as_str) == Some(E2EE_UPDATE_REQUIRED)
            && plain.get("version") == Some(&Value::from(E2EE_VERSION))
            && plain.len() == 3
        {
            return Err(Error::new(E2EE_UPDATE_REQUIRED));
        }
        if self.role == Direction::Daemon
            && kind == Some("e2ee_hello")
            && serialize(&plain) == self.hello
        {
            if handshaking {
                self.handshake(RecordKind::Offer, self.nonce.to_vec())
                    .await?;
            }
            return Ok(());
        }
        Err(protocol_error())
    }

    async fn receive_handshake(self: &Arc<Self>, record: EncryptedRecord) -> Result<(), Error> {
        if record.sequence != 0 {
            return Err(mismatch());
        }
        if self.role == Direction::Client && record.kind == RecordKind::Offer {
            {
                let mut state = lock(&self.state);
                if !equal_bytes(&record.payload, &self.nonce)
                    || state
                        .session
                        .is_some_and(|session| !equal_bytes(&session, &record.session))
                {
                    return Err(mismatch());
                }
                state.session = Some(record.session);
            }
            return self.handshake(RecordKind::Confirm, Vec::new()).await;
        }
        let session = lock(&self.state).session;
        if !session.is_some_and(|session| equal_bytes(&record.session, &session))
            || !record.payload.is_empty()
        {
            return Err(mismatch());
        }
        match (self.role, record.kind) {
            (Direction::Daemon, RecordKind::Confirm) => {
                self.handshake(RecordKind::Ack, Vec::new()).await?;
                self.open();
            }
            (Direction::Client, RecordKind::Ack) => self.open(),
            _ => return Err(mismatch()),
        }
        Ok(())
    }

    /// Queues a handshake record before returning.
    fn handshake(self: &Arc<Self>, kind: RecordKind, payload: Vec<u8>) -> SendFuture {
        let Some(session) = lock(&self.state).session else {
            return failed_send();
        };
        let record = EncryptedRecord {
            kind,
            direction: self.role,
            sequence: 0,
            session,
            payload,
        };
        let Ok(ciphertext) = encode_record(&self.key, &record) else {
            return failed_send();
        };
        let queued = self.queue_write(
            &mut lock(&self.state),
            Frame::Text(bytes_to_base64(&ciphertext)),
        );
        match queued {
            Some(result) => written(result),
            None => {
                self.fail_code(E2EE_PROTOCOL_ERROR);
                failed_send()
            }
        }
    }

    /// Adds to the ordered write queue. Runs under the state lock, so sequence order
    /// is wire order. Returns `None` when the queue is full.
    fn queue_write(
        self: &Arc<Self>,
        state: &mut State,
        data: Frame,
    ) -> Option<oneshot::Receiver<Result<(), Error>>> {
        let bytes = data.byte_length();
        if state.outbound_bytes + bytes > MAX_QUEUE_BYTES
            || state.outbound_frames >= MAX_QUEUE_FRAMES
        {
            return None;
        }
        state.outbound_bytes += bytes;
        state.outbound_frames += 1;
        let (done, result) = oneshot::channel();
        let _ = self.outbound.send(Outbound {
            channel: self.clone(),
            data,
            done,
        });
        Some(result)
    }

    fn open(self: &Arc<Self>) {
        let (queued, overflowed, callbacks) = {
            let mut state = lock(&self.state);
            if state.phase != Phase::Handshaking {
                return;
            }
            state.phase = Phase::Open;
            state.stop_timers();
            state.pending_bytes = 0;
            // Queued under the same lock, ahead of any send made from a callback.
            let mut queued = Vec::new();
            let mut overflowed = false;
            for data in std::mem::take(&mut state.pending) {
                match self.queue_record(&mut state, data) {
                    Ok(sending) => queued.push(sending),
                    Err(full) => overflowed |= full,
                }
            }
            (queued, overflowed, state.open_callbacks.clone())
        };
        if overflowed {
            self.fail_code(E2EE_PROTOCOL_ERROR);
        }
        for result in queued {
            let channel = self.clone();
            let sending = written(result);
            drop(eager(async move {
                if sending.await.is_err() {
                    channel.fail_code(E2EE_PROTOCOL_ERROR);
                }
            }));
        }
        self.events.open();
        for callback in callbacks {
            callback();
        }
    }

    /// Seals and queues one application record. `Err(true)` means the queue is full.
    fn queue_record(
        self: &Arc<Self>,
        state: &mut State,
        data: Frame,
    ) -> Result<oneshot::Receiver<Result<(), Error>>, bool> {
        let session = state.session.ok_or(false)?;
        if state.phase != Phase::Open || state.send_sequence > MAX_SEQUENCE {
            return Err(false);
        }
        let is_text = matches!(data, Frame::Text(_));
        let record = EncryptedRecord {
            kind: if is_text {
                RecordKind::Text
            } else {
                RecordKind::Binary
            },
            direction: self.role,
            sequence: state.send_sequence,
            session,
            payload: match data {
                Frame::Text(text) => text.into_bytes(),
                Frame::Binary(bytes) => bytes,
            },
        };
        state.send_sequence += 1;
        let ciphertext = encode_record(&self.key, &record).map_err(|_| false)?;
        let wire = if is_text {
            Frame::Text(bytes_to_base64(&ciphertext))
        } else {
            Frame::Binary(ciphertext)
        };
        self.queue_write(state, wire).ok_or(true)
    }

    /// Encrypts and queues `data` (held until open while handshaking) before returning.
    pub fn send(self: &Arc<Self>, data: impl Into<Frame>) -> SendFuture {
        let data = data.into();
        let length = match &data {
            Frame::Text(text) => utf16_length(text),
            Frame::Binary(bytes) => bytes.len(),
        };
        if length > MAX_FRAME_BYTES || self.outbound_wire_byte_length(&data) > MAX_FRAME_BYTES {
            return failed_send();
        }
        let mut state = lock(&self.state);
        if state.phase == Phase::Handshaking {
            let bytes = data.byte_length();
            if state.pending.len() >= MAX_QUEUE_FRAMES
                || state.pending_bytes + bytes > MAX_QUEUE_BYTES
            {
                drop(state);
                self.fail_code(E2EE_PROTOCOL_ERROR);
                return failed_send();
            }
            state.pending.push(data);
            state.pending_bytes += bytes;
            return std::future::ready(Ok(())).boxed();
        }
        let queued = self.queue_record(&mut state, data);
        drop(state);
        match queued {
            Ok(result) => written(result),
            Err(full) => {
                if full {
                    self.fail_code(E2EE_PROTOCOL_ERROR);
                }
                failed_send()
            }
        }
    }

    pub fn outbound_wire_byte_length(&self, data: &Frame) -> usize {
        match data {
            Frame::Text(text) => amble_v2_base64_wire_byte_length(text.len()),
            Frame::Binary(bytes) => bytes.len() + OVERHEAD,
        }
    }

    /// Local-only failure context for adapters; does not affect wire closure.
    pub fn diagnostic_reason(&self) -> Option<E2eeDiagnosticReason> {
        lock(&self.state).diagnostic_reason
    }

    fn fail_code(&self, code: &str) {
        self.fail(code, default_reason(code));
    }

    fn fail(&self, code: &str, reason: E2eeDiagnosticReason) {
        {
            let mut state = lock(&self.state);
            if state.phase == Phase::Closed {
                return;
            }
            state.diagnostic_reason = Some(reason);
        }
        self.finish(close_code(code), code);
        self.events
            .error(with_e2ee_diagnostic(Error::new(code), reason));
        self.transport.close(close_code(code), code);
    }

    fn finish(&self, code: u16, reason: &str) {
        let callbacks = {
            let mut state = lock(&self.state);
            if state.phase == Phase::Closed {
                return;
            }
            state.phase = Phase::Closed;
            state.stop_timers();
            state.pending.clear();
            state.pending_bytes = 0;
            state.close_callbacks.clone()
        };
        self.events.closed(code, reason);
        for callback in callbacks {
            callback();
        }
    }

    /// Closes with 1000 "Normal closure".
    pub fn close(&self) {
        self.close_with(1000, "Normal closure");
    }

    pub fn close_with(&self, code: u16, reason: &str) {
        self.finish(code, reason);
        self.transport.close(code, reason);
    }

    pub fn is_open(&self) -> bool {
        self.phase() == Phase::Open
    }

    pub fn on_transition_to_open(&self, f: impl Fn() + Send + Sync + 'static) {
        lock(&self.state).open_callbacks.push(Arc::new(f));
    }

    pub fn on_close(&self, f: impl Fn() + Send + Sync + 'static) {
        lock(&self.state).close_callbacks.push(Arc::new(f));
    }
}

impl TransportHandler for AmbleV2Channel {
    fn handle_message(self: Arc<Self>, message: TransportMessage) -> Delivery {
        let size = match &message.data {
            Frame::Text(text) => utf16_length(text) * 2,
            Frame::Binary(bytes) => bytes.len(),
        };
        let mut state = lock(&self.state);
        if state.phase == Phase::Closed {
            return delivered();
        }
        if size > MAX_QUEUE_BYTES
            || state.queued_bytes + size > MAX_QUEUE_BYTES
            || state.queued_frames >= MAX_QUEUE_FRAMES
        {
            drop(state);
            self.fail_code(E2EE_PROTOCOL_ERROR);
            return delivered();
        }
        state.queued_bytes += size;
        state.queued_frames += 1;
        let (done, processed) = oneshot::channel();
        let _ = self.inbound.send(Inbound {
            channel: self.clone(),
            message,
            size,
            done,
        });
        drop(state);
        async {
            let _ = processed.await;
        }
        .boxed()
    }

    fn handle_close(self: Arc<Self>, code: u16, reason: &str) {
        self.finish(code, reason);
    }

    fn handle_error(self: Arc<Self>, _error: Error) {
        self.fail(E2EE_PROTOCOL_ERROR, E2eeDiagnosticReason::TransportFailure);
    }
}

/// Creates the client side and starts sending the v2 hello.
pub fn create_amble_v2_client_channel(
    transport: Arc<dyn Transport>,
    daemon_public_key_b64: &str,
    events: EncryptedChannelEvents,
) -> Result<Arc<AmbleV2Channel>, Error> {
    let pair = generate_key_pair();
    let nonce = random_session_bytes();
    let hello = json!({
        "type": "e2ee_hello",
        "version": E2EE_VERSION,
        "key": export_public_key(&pair.public_key)?,
        "nonce": bytes_to_base64(&nonce),
    })
    .to_string();
    let key = derive_shared_key(&pair.secret_key, &import_public_key(daemon_public_key_b64)?)?;
    let options = Options {
        role: Direction::Client,
        nonce,
        session: None,
        hello,
    };
    let channel = AmbleV2Channel::new(transport, key, events, options);
    channel.start();
    Ok(channel)
}

type Outcome = Result<Arc<AmbleV2Channel>, Error>;
type Settle = Arc<Mutex<Option<oneshot::Sender<Outcome>>>>;

fn settle(result: &Settle, outcome: Outcome) {
    if let Some(tx) = lock(result).take() {
        let _ = tx.send(outcome);
    }
}

#[derive(Default)]
struct Admission {
    done: bool,
    rejecting_legacy: bool,
    channel: Option<Arc<AmbleV2Channel>>,
    deadline: Option<AbortHandle>,
}

struct DaemonAdmission {
    transport: Arc<dyn Transport>,
    pair: KeyPair,
    events: EncryptedChannelEvents,
    state: Mutex<Admission>,
    result: Settle,
}

impl DaemonAdmission {
    fn claim(&self) -> bool {
        let mut state = lock(&self.state);
        if state.done {
            return false;
        }
        state.done = true;
        if let Some(deadline) = state.deadline.take() {
            deadline.abort();
        }
        true
    }

    fn fail(&self, code: &str, reason: E2eeDiagnosticReason) {
        if !self.claim() {
            return;
        }
        let error = with_e2ee_diagnostic(Error::new(code), reason);
        settle(&self.result, Err(error));
        self.transport.close(close_code(code), code);
    }

    fn channel(&self) -> Option<Arc<AmbleV2Channel>> {
        lock(&self.state).channel.clone()
    }

    fn admit(&self, hello: Map<String, Value>) -> Result<(), Error> {
        if hello.get("type").and_then(Value::as_str) != Some("e2ee_hello") || hello.len() != 4 {
            return Err(protocol_error());
        }
        let client_key = hello
            .get("key")
            .and_then(Value::as_str)
            .ok_or_else(protocol_error)?;
        let nonce = parse_nonce(hello.get("nonce"))?;
        let key = derive_shared_key(&self.pair.secret_key, &import_public_key(client_key)?)?;
        if !self.claim() {
            return Ok(());
        }

        // Filled in once the channel exists; weak so the callbacks do not own it.
        let cell: Arc<Mutex<Weak<AmbleV2Channel>>> = Arc::default();
        let (opened, result, user) = (cell.clone(), self.result.clone(), self.events.clone());
        let events = self.events.clone().on_open(move || {
            if let Some(channel) = lock(&opened).upgrade() {
                settle(&result, Ok(channel));
            }
            user.open();
        });
        let (closed, result, user) = (cell.clone(), self.result.clone(), self.events.clone());
        let events = events.on_close(move |code, reason| {
            let diagnostic = lock(&closed)
                .upgrade()
                .and_then(|channel| channel.diagnostic_reason())
                .unwrap_or(E2eeDiagnosticReason::ClosedDuringHandshake);
            let error = with_e2ee_diagnostic(Error::new(reason), diagnostic);
            settle(&result, Err(error));
            user.closed(code, reason);
        });

        let options = Options {
            role: Direction::Daemon,
            nonce,
            session: Some(random_session_bytes()),
            hello: serialize(&hello),
        };
        let channel = AmbleV2Channel::new(self.transport.clone(), key, events, options);
        *lock(&cell) = Arc::downgrade(&channel);
        lock(&self.state).channel = Some(channel.clone());
        channel.start();
        Ok(())
    }
}

impl TransportHandler for DaemonAdmission {
    fn handle_message(self: Arc<Self>, message: TransportMessage) -> Delivery {
        if let Some(channel) = self.channel() {
            return channel.handle_message(message);
        }
        {
            let state = lock(&self.state);
            if state.done || state.rejecting_legacy {
                return delivered();
            }
        }
        let outcome = parse_plain(&message).and_then(|hello| {
            let hello = hello.ok_or_else(protocol_error)?;
            let legacy = hello.get("type").and_then(Value::as_str) == Some("e2ee_hello")
                && hello.get("version") != Some(&Value::from(E2EE_VERSION));
            if !legacy {
                return self.admit(hello);
            }
            lock(&self.state).rejecting_legacy = true;
            let rejection = json!({
                "type": "e2ee_error",
                "code": E2EE_UPDATE_REQUIRED,
                "version": E2EE_VERSION,
            });
            let sending = self.transport.send(Frame::Text(rejection.to_string()));
            let admission = self.clone();
            drop(eager(async move {
                let _ = sending.await;
                admission.fail(E2EE_UPDATE_REQUIRED, default_reason(E2EE_UPDATE_REQUIRED));
            }));
            Ok(())
        });
        if let Err(error) = outcome {
            let reason = match e2ee_diagnostic_reason(&error) {
                E2eeDiagnosticReason::ProtocolError => E2eeDiagnosticReason::MalformedFrame,
                other => other,
            };
            self.fail(safe_code(&error), reason);
        }
        delivered()
    }

    fn handle_close(self: Arc<Self>, code: u16, reason: &str) {
        match self.channel() {
            Some(channel) => channel.handle_close(code, reason),
            None => self.fail(
                E2EE_PROTOCOL_ERROR,
                E2eeDiagnosticReason::ClosedDuringHandshake,
            ),
        }
    }

    fn handle_error(self: Arc<Self>, error: Error) {
        match self.channel() {
            Some(channel) => channel.handle_error(error),
            None => self.fail(E2EE_PROTOCOL_ERROR, E2eeDiagnosticReason::TransportFailure),
        }
    }
}

/// Creates the daemon side.
///
/// The transport handler is installed before this returns; the future resolves once
/// both ends have confirmed the session.
pub fn create_amble_v2_daemon_channel(
    transport: Arc<dyn Transport>,
    pair: KeyPair,
    events: EncryptedChannelEvents,
) -> impl Future<Output = Result<Arc<AmbleV2Channel>, Error>> + Send {
    let (tx, rx) = oneshot::channel();
    let admission = Arc::new(DaemonAdmission {
        transport: transport.clone(),
        pair,
        events,
        state: Mutex::default(),
        result: Arc::new(Mutex::new(Some(tx))),
    });
    let deadline = Instant::now() + HANDSHAKE_DEADLINE;
    let weak = Arc::downgrade(&admission);
    let timer = tokio::spawn(async move {
        sleep_until(deadline).await;
        if let Some(admission) = weak.upgrade() {
            let code = E2EE_HANDSHAKE_TIMEOUT;
            admission.fail(code, default_reason(code));
        }
    });
    lock(&admission.state).deadline = Some(timer.abort_handle());
    transport.set_handler(admission);
    async move { rx.await.unwrap_or_else(|_| Err(protocol_error())) }
}
