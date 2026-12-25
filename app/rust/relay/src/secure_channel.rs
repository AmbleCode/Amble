//! Endpoint security for relay-carried daemon sessions.
//!
//! This is the one entrypoint both endpoints use to secure a transport. It owns
//! the handshake, record protection, counters, retries, termination and the
//! negotiated security mode. Relay adapters own routing and physical I/O;
//! daemon admission owns credentials and authorization.
//!
//! Two modes exist during migration:
//!
//! - protected: `Noise_NK_25519_ChaChaPoly_SHA256` bound to the daemon's static
//!   key, with authenticated record framing. Handshake messages travel byte-exact
//!   (base64) inside the `e2ee_hello` / `e2ee_ready` JSON envelopes under `protected`.
//! - legacy: the box construction in [`crate::encrypted_channel`]. It has no replay
//!   protection. Chosen only when the peer omits `protected` and policy allows it.
//!
//! A present but invalid `protected` field never falls back to legacy.

use crate::amble_v2_channel::{
    amble_v2_max_plaintext_byte_length, create_amble_v2_client_channel,
    create_amble_v2_daemon_channel, AmbleV2Channel,
};
use crate::amble_v2_record::E2EE_UPDATE_REQUIRED;
use crate::base64::{base64_to_bytes, bytes_to_base64, js_trim};
use crate::crypto::{
    derive_shared_key, export_public_key, generate_key_pair, import_public_key, KeyPair, SharedKey,
};
use crate::encrypted_channel::{
    base64_encrypted_wire_byte_length, lock, max_base64_encrypted_plaintext_byte_length,
    preview_text, ready_text, supports_binary_ciphertext, valid_capabilities, ChannelState,
    EncryptedChannel, EncryptedChannelEvents, EncryptedChannelOptions,
};
use crate::error::Error;
use crate::transport::{
    delivered, eager, fatal_utf8, Delivery, Frame, SendFuture, Transport, TransportHandler,
    TransportMessage,
};
use amble_relay_noise::{
    create_noise_initiator, create_noise_responder, decode_protected_record,
    encode_protected_record, protected_record_byte_length, CipherState, FrameKind, NoiseHandshake,
    NoiseInitiatorOptions, NoiseKeyPair, NoiseProtocolError, NoiseResponderOptions,
};
use futures_util::future::{BoxFuture, FutureExt};
use serde_json::Value;
use std::fmt;
use std::future::Future;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tokio::sync::oneshot;
use tokio::task::AbortHandle;
use tokio::time::{interval_at, Instant, MissedTickBehavior};

/// Owner decision: Amble endpoint protocol v2 is retired on this date (ADR-0123).
/// From 00:00 UTC on it, a v2-only peer is refused with the only close a v2 client
/// understands (4004, `E2EE_UPDATE_REQUIRED`) and a new peer uses Noise.
pub const AMBLE_V2_RETIREMENT_DATE: &str = "2026-12-25";
/// [`AMBLE_V2_RETIREMENT_DATE`] at 00:00 UTC, in Unix milliseconds.
const AMBLE_V2_RETIREMENT_AT_MS: i64 = 1_798_156_800_000;

pub const PROTECTED_MODE_REQUIRED_CLOSE_CODE: u16 = 1008;
pub const PROTECTED_MODE_REQUIRED_CLOSE_REASON: &str = "protected endpoint security required";
/// Client-side close when a protected handshake fails. Browser-safe (4000-4999).
pub const PROTECTED_HANDSHAKE_FAILED_CLOSE_CODE: u16 = 4002;
/// Client-side close when an inbound record fails authentication or framing.
/// Browsers accept only 1000 or 3000-4999, so a client must never send 1011.
pub const PROTECTED_RECORD_FAILED_CLOSE_CODE: u16 = 4003;
/// Daemon-side close for the same failures.
const DAEMON_RECORD_FAILURE_CLOSE_CODE: u16 = 1011;
const REHANDSHAKE_REJECTION_CODE: u16 = 1008;
const REHANDSHAKE_MISMATCH_CLOSE_REASON: &str = "E2EE re-handshake transcript mismatch";

const NOISE_PROLOGUE: &[u8] = b"paseo-relay-e2ee/1";
const PROTECTED_ENVELOPE_VERSION: u8 = 1;
const PARAMS_VERSION: u8 = 0x01;
const PARAM_FLAG_BINARY_CIPHERTEXT: u8 = 0x01;
const HANDSHAKE_RETRY: Duration = Duration::from_millis(1000);
const MAX_PENDING_SENDS: usize = 200;

pub type SecureChannelEvents = EncryptedChannelEvents;
pub type Callback = Arc<dyn Fn() + Send + Sync>;
/// The current time in Unix milliseconds; decides the v2 retirement.
pub type Clock = Arc<dyn Fn() -> i64 + Send + Sync>;

pub fn system_clock() -> Clock {
    Arc::new(|| {
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |elapsed| elapsed.as_millis() as i64)
    })
}

pub fn amble_v2_retired_at(now_unix_ms: i64) -> bool {
    now_unix_ms >= AMBLE_V2_RETIREMENT_AT_MS
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub enum SecurityMode {
    #[default]
    Legacy,
    Protected,
}

/// A refused handshake; carries the close the caller should send.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SecureChannelRejectedError {
    pub message: String,
    pub close_code: u16,
    pub close_reason: String,
}

impl SecureChannelRejectedError {
    fn new(message: &str, close_code: u16, close_reason: &str) -> Self {
        Self {
            message: message.to_owned(),
            close_code,
            close_reason: close_reason.to_owned(),
        }
    }
}

/// Why a secure channel could not be opened.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SecureChannelError {
    /// Policy refused the peer.
    Rejected(SecureChannelRejectedError),
    /// A malformed or failed handshake.
    Failed(Error),
}

impl SecureChannelError {
    pub fn message(&self) -> &str {
        match self {
            Self::Rejected(rejected) => &rejected.message,
            Self::Failed(error) => error.message(),
        }
    }

    pub fn rejected(&self) -> Option<&SecureChannelRejectedError> {
        match self {
            Self::Rejected(rejected) => Some(rejected),
            Self::Failed(_) => None,
        }
    }
}

impl fmt::Display for SecureChannelError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.message())
    }
}

impl std::error::Error for SecureChannelError {}

impl From<Error> for SecureChannelError {
    fn from(error: Error) -> Self {
        Self::Failed(error)
    }
}

impl From<NoiseProtocolError> for SecureChannelError {
    fn from(error: NoiseProtocolError) -> Self {
        Self::Failed(noise_error(error))
    }
}

fn noise_error(error: NoiseProtocolError) -> Error {
    Error::new(error.message())
}

fn retired_error() -> SecureChannelError {
    // Message and reason are both the fixed wire value: an older peer only
    // recognizes that exact string.
    SecureChannelError::Rejected(SecureChannelRejectedError::new(
        E2EE_UPDATE_REQUIRED,
        4004,
        E2EE_UPDATE_REQUIRED,
    ))
}

fn protected_required(message: &str) -> SecureChannelError {
    SecureChannelError::Rejected(SecureChannelRejectedError::new(
        message,
        PROTECTED_MODE_REQUIRED_CLOSE_CODE,
        PROTECTED_MODE_REQUIRED_CLOSE_REASON,
    ))
}

/// A secured channel in any mode.
pub trait SecureChannel: Send + Sync {
    /// Protects and sends. The frame is handed to the transport (or queued while
    /// handshaking) before this returns.
    fn send(&self, data: Frame) -> SendFuture;
    fn close_with(&self, code: u16, reason: &str);
    /// Closes with 1000 "Normal closure".
    fn close(&self) {
        self.close_with(1000, "Normal closure");
    }
    fn is_open(&self) -> bool;
    /// Fails until the channel opens.
    fn security_mode(&self) -> Result<SecurityMode, Error>;
    /// Bytes the transport will carry for `data`, including protection overhead.
    fn outbound_wire_byte_length(&self, data: &Frame) -> usize;
    fn on_transition_to_open(&self, callback: Callback);
    fn on_close(&self, callback: Callback);
}

impl SecureChannel for EncryptedChannel {
    fn send(&self, data: Frame) -> SendFuture {
        EncryptedChannel::send(self, data)
    }
    fn close_with(&self, code: u16, reason: &str) {
        EncryptedChannel::close_with(self, code, reason);
    }
    fn is_open(&self) -> bool {
        EncryptedChannel::is_open(self)
    }
    fn security_mode(&self) -> Result<SecurityMode, Error> {
        Ok(SecurityMode::Legacy)
    }
    fn outbound_wire_byte_length(&self, data: &Frame) -> usize {
        EncryptedChannel::outbound_wire_byte_length(self, data)
    }
    fn on_transition_to_open(&self, callback: Callback) {
        EncryptedChannel::on_transition_to_open(self, move || callback());
    }
    fn on_close(&self, callback: Callback) {
        EncryptedChannel::on_close(self, move || callback());
    }
}

/// Previous-release Amble endpoint protocol v2. Reported as legacy: it is not
/// Noise, so a protected minimum refuses it.
struct AmbleV2Inner(Arc<AmbleV2Channel>);

impl SecureChannel for AmbleV2Inner {
    fn send(&self, data: Frame) -> SendFuture {
        self.0.send(data)
    }
    fn close_with(&self, code: u16, reason: &str) {
        self.0.close_with(code, reason);
    }
    fn is_open(&self) -> bool {
        self.0.is_open()
    }
    fn security_mode(&self) -> Result<SecurityMode, Error> {
        Ok(SecurityMode::Legacy)
    }
    fn outbound_wire_byte_length(&self, data: &Frame) -> usize {
        self.0.outbound_wire_byte_length(data)
    }
    fn on_transition_to_open(&self, callback: Callback) {
        self.0.on_transition_to_open(move || callback());
    }
    fn on_close(&self, callback: Callback) {
        self.0.on_close(move || callback());
    }
}

/// Selects the previous-release endpoint protocol for a client.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PeerProtocol {
    AmbleV2,
}

#[derive(Clone)]
pub struct ClientSecureChannelOptions {
    pub daemon_public_key_b64: String,
    /// Lowest mode this client accepts.
    pub minimum_mode: SecurityMode,
    /// Speak endpoint protocol v2 instead of offering Noise. Only for a daemon
    /// known to be a previous-release Amble host.
    pub peer_protocol: Option<PeerProtocol>,
    pub events: SecureChannelEvents,
    pub clock: Clock,
}

impl ClientSecureChannelOptions {
    pub fn new(daemon_public_key_b64: impl Into<String>) -> Self {
        Self {
            daemon_public_key_b64: daemon_public_key_b64.into(),
            minimum_mode: SecurityMode::Legacy,
            peer_protocol: None,
            events: SecureChannelEvents::default(),
            clock: system_clock(),
        }
    }
}

#[derive(Clone)]
pub struct DaemonSecureChannelOptions {
    pub daemon_key_pair: KeyPair,
    /// Lowest mode this daemon admits, evaluated when the hello arrives so a
    /// policy change applies to every admission from that moment on.
    pub minimum_mode: Arc<dyn Fn() -> SecurityMode + Send + Sync>,
    pub events: SecureChannelEvents,
    pub clock: Clock,
}

impl DaemonSecureChannelOptions {
    pub fn new(daemon_key_pair: KeyPair) -> Self {
        Self {
            daemon_key_pair,
            minimum_mode: Arc::new(SecurityMode::default),
            events: SecureChannelEvents::default(),
            clock: system_clock(),
        }
    }

    /// Sets a fixed minimum.
    pub fn minimum(mut self, mode: SecurityMode) -> Self {
        self.minimum_mode = Arc::new(move || mode);
        self
    }
}

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

#[derive(Clone, Copy, PartialEq, Eq)]
enum Phase {
    Handshaking,
    Open,
    Closed,
}

/// Phase and close callbacks, shared with the mode implementation without
/// keeping the channel itself alive.
struct Lifecycle(Mutex<LifecycleState>);

struct LifecycleState {
    phase: Phase,
    notified: bool,
    on_close: Vec<Callback>,
}

impl Lifecycle {
    fn phase(&self) -> Phase {
        lock(&self.0).phase
    }

    fn notify_closed(&self) {
        let callbacks = {
            let mut state = lock(&self.0);
            state.phase = Phase::Closed;
            if std::mem::replace(&mut state.notified, true) {
                return;
            }
            state.on_close.clone()
        };
        for callback in callbacks {
            callback();
        }
    }
}

struct ClientHandshake {
    minimum_mode: SecurityMode,
    noise: NoiseHandshake,
    legacy_shared_key: SharedKey,
}

#[derive(Default)]
struct ClientState {
    handshake: Option<ClientHandshake>,
    inner: Option<Arc<dyn SecureChannel>>,
    pending: Vec<Frame>,
    on_open: Vec<Callback>,
}

/// Waits for the daemon's ready, selects the mode, then delegates records to the
/// mode's implementation.
struct ClientSecureChannel {
    transport: Arc<dyn Transport>,
    events: SecureChannelEvents,
    lifecycle: Arc<Lifecycle>,
    state: Mutex<ClientState>,
}

/// Secures a transport as the initiator. Returns once the hello has been sent;
/// `events.onopen` fires when the channel is usable. Sends queued before open are
/// flushed in order after the handshake, keeping the newest 200.
pub fn open_client_secure_channel(
    transport: Arc<dyn Transport>,
    options: ClientSecureChannelOptions,
) -> Result<Arc<dyn SecureChannel>, SecureChannelError> {
    let ClientSecureChannelOptions {
        daemon_public_key_b64,
        minimum_mode,
        peer_protocol,
        events,
        clock,
    } = options;
    if peer_protocol == Some(PeerProtocol::AmbleV2) {
        // COMPAT(ambleV2Retirement): v2 admitted until 2026-12-25; refused from that date.
        if amble_v2_retired_at(clock()) {
            return Err(retired_error());
        }
        if minimum_mode == SecurityMode::Protected {
            return Err(protected_required(
                "amble-v2 peer cannot satisfy a protected minimum",
            ));
        }
        let channel = create_amble_v2_client_channel(transport, &daemon_public_key_b64, events)?;
        return Ok(Arc::new(AmbleV2Inner(channel)));
    }
    let daemon_public_key = import_public_key(&daemon_public_key_b64)?;

    // Separate ephemeral keys per protocol: the legacy box key is routing and
    // compatibility input only; the Noise ephemeral lives inside the handshake.
    let legacy_key_pair = generate_key_pair();
    let legacy_shared_key = derive_shared_key(&legacy_key_pair.secret_key, &daemon_public_key)?;
    let mut noise = create_noise_initiator(NoiseInitiatorOptions {
        remote_static: &daemon_public_key,
        prologue: NOISE_PROLOGUE,
        ephemeral: None,
    })?;
    let msg1 = noise.write_message(&encode_params(true))?;
    let hello = format!(
        r#"{{"type":"e2ee_hello","key":{},"capabilities":{{"binaryCiphertext":true}},"protected":{{"v":{PROTECTED_ENVELOPE_VERSION},"message":{}}}}}"#,
        Value::from(export_public_key(&legacy_key_pair.public_key)?),
        Value::from(bytes_to_base64(&msg1)),
    );

    let channel = Arc::new(ClientSecureChannel {
        transport: transport.clone(),
        events: events.clone(),
        lifecycle: Arc::new(Lifecycle(Mutex::new(LifecycleState {
            phase: Phase::Handshaking,
            notified: false,
            on_close: Vec::new(),
        }))),
        state: Mutex::new(ClientState {
            handshake: Some(ClientHandshake {
                minimum_mode,
                noise,
                legacy_shared_key,
            }),
            ..ClientState::default()
        }),
    });
    transport.set_handler(channel.clone());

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
    let clear_retry: Callback = {
        let retry = retry.clone();
        Arc::new(move || {
            if let Some(task) = lock(&retry).take() {
                task.abort();
            }
        })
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
            if retrying.is_open() || retrying.lifecycle.phase() == Phase::Closed {
                break;
            }
            send_hello();
        }
    });
    *lock(&retry) = Some(task.abort_handle());

    Ok(channel)
}

impl ClientSecureChannel {
    fn handle_ready(self: &Arc<Self>, message: &TransportMessage) -> Delivery {
        if self.lifecycle.phase() != Phase::Handshaking || message.is_binary {
            return delivered();
        }
        // Not handshake traffic; ignore while handshaking.
        let Ok(ready) = serde_json::from_str::<Value>(&message.data.lossy_text()) else {
            return delivered();
        };
        if ready.get("type").is_none_or(|t| t != "e2ee_ready") {
            return delivered();
        }
        let Some(handshake) = lock(&self.state).handshake.take() else {
            return delivered();
        };
        // A ready that fails validation is a broken or tampered handshake, never
        // unrelated traffic to wait past.
        let opened = if !valid_capabilities(&ready) || !valid_protected(&ready) {
            Err(Error::new("malformed ready envelope"))
        } else {
            match ready.get("protected") {
                Some(envelope) => self.open_protected(handshake, envelope),
                None => self.open_legacy(handshake, &ready),
            }
        };
        match opened {
            Ok(inner) => self.become_open(inner),
            Err(error) => {
                self.events.error(error.clone());
                self.fail(PROTECTED_HANDSHAKE_FAILED_CLOSE_CODE, error.message());
                delivered()
            }
        }
    }

    fn open_protected(
        &self,
        mut handshake: ClientHandshake,
        envelope: &Value,
    ) -> Result<Arc<dyn SecureChannel>, Error> {
        let msg2 = envelope_message(envelope)?;
        // The daemon may only narrow what was offered, and binary was offered.
        let payload = handshake.noise.read_message(&msg2).map_err(noise_error)?;
        let binary_ciphertext = decode_params(&payload).map_err(noise_error)?;
        let keys = handshake.noise.split().map_err(noise_error)?;
        let protected = ProtectedChannel::new(
            self.transport.clone(),
            self.events.clone(),
            keys.send,
            keys.receive,
            binary_ciphertext,
            None,
            PROTECTED_RECORD_FAILED_CLOSE_CODE,
        );
        self.transport.set_handler(protected.clone());
        Ok(protected)
    }

    fn open_legacy(
        &self,
        handshake: ClientHandshake,
        ready: &Value,
    ) -> Result<Arc<dyn SecureChannel>, Error> {
        if handshake.minimum_mode == SecurityMode::Protected {
            return Err(Error::new("daemon offered only legacy endpoint security"));
        }
        let legacy = EncryptedChannel::new(
            self.transport.clone(),
            handshake.legacy_shared_key,
            self.events.clone(),
            EncryptedChannelOptions {
                daemon_key_pair: None,
                binary_ciphertext: supports_binary_ciphertext(ready),
            },
        );
        legacy.set_state(ChannelState::Open);
        Ok(legacy)
    }

    fn become_open(self: &Arc<Self>, inner: Arc<dyn SecureChannel>) -> Delivery {
        let (callbacks, pending) = {
            let mut state = lock(&self.state);
            state.inner = Some(inner.clone());
            lock(&self.lifecycle.0).phase = Phase::Open;
            (state.on_open.clone(), std::mem::take(&mut state.pending))
        };
        // The mode implementation now owns the transport callbacks; mirror its close.
        let lifecycle = self.lifecycle.clone();
        inner.on_close(Arc::new(move || lifecycle.notify_closed()));
        self.events.open();
        for callback in callbacks {
            callback();
        }
        let channel = self.clone();
        eager(async move {
            for item in pending {
                if let Err(error) = inner.send(item).await {
                    channel.events.error(error.clone());
                    channel.fail(PROTECTED_RECORD_FAILED_CLOSE_CODE, error.message());
                    break;
                }
            }
        })
    }

    fn fail(&self, code: u16, reason: &str) {
        if self.lifecycle.phase() == Phase::Closed {
            return;
        }
        self.lifecycle.notify_closed();
        self.transport.close(code, reason);
    }

    fn inner(&self) -> Option<Arc<dyn SecureChannel>> {
        lock(&self.state).inner.clone()
    }
}

impl TransportHandler for ClientSecureChannel {
    fn handle_message(self: Arc<Self>, message: TransportMessage) -> Delivery {
        self.handle_ready(&message)
    }

    /// Transport closed while this wrapper still owned its callbacks.
    fn handle_close(self: Arc<Self>, code: u16, reason: &str) {
        self.events.closed(code, reason);
        lock(&self.state).handshake = None;
        self.lifecycle.notify_closed();
    }

    fn handle_error(self: Arc<Self>, error: Error) {
        self.events.error(error);
    }
}

impl SecureChannel for ClientSecureChannel {
    fn send(&self, data: Frame) -> SendFuture {
        let inner = {
            let mut state = lock(&self.state);
            match self.lifecycle.phase() {
                Phase::Handshaking => {
                    if state.pending.len() >= MAX_PENDING_SENDS {
                        state.pending.remove(0);
                    }
                    state.pending.push(data);
                    return std::future::ready(Ok(())).boxed();
                }
                Phase::Open => state.inner.clone(),
                Phase::Closed => None,
            }
        };
        match inner {
            Some(inner) => inner.send(data),
            None => std::future::ready(Err(Error::new("Channel not open"))).boxed(),
        }
    }

    fn close_with(&self, code: u16, reason: &str) {
        self.lifecycle.notify_closed();
        match self.inner() {
            Some(inner) => inner.close_with(code, reason),
            None => {
                lock(&self.state).handshake = None;
                self.transport.close(code, reason);
            }
        }
    }

    fn is_open(&self) -> bool {
        self.lifecycle.phase() == Phase::Open && self.inner().is_some_and(|inner| inner.is_open())
    }

    fn security_mode(&self) -> Result<SecurityMode, Error> {
        match self.inner() {
            Some(inner) => inner.security_mode(),
            None => Err(Error::new(
                "security mode is unknown until the channel opens",
            )),
        }
    }

    fn outbound_wire_byte_length(&self, data: &Frame) -> usize {
        if let Some(inner) = self.inner() {
            return inner.outbound_wire_byte_length(data);
        }
        // Mode unknown while handshaking: report the larger of the two.
        let plaintext = data.byte_length();
        base64_encrypted_wire_byte_length(plaintext).max(base64_length(record_length(plaintext)))
    }

    fn on_transition_to_open(&self, callback: Callback) {
        lock(&self.state).on_open.push(callback);
    }

    fn on_close(&self, callback: Callback) {
        lock(&self.lifecycle.0).on_close.push(callback);
    }
}

// ---------------------------------------------------------------------------
// Daemon
// ---------------------------------------------------------------------------

type Pending = BoxFuture<'static, Result<Arc<dyn SecureChannel>, SecureChannelError>>;

enum Stage {
    /// Waiting for the hello.
    Hello,
    /// A hello is being accepted; later frames wait.
    Buffering(Vec<TransportMessage>),
    Live,
}

struct GateState {
    stage: Stage,
    channel: Option<Arc<dyn TransportHandler>>,
    closed: bool,
}

/// The daemon's transport handler until a mode implementation takes over.
struct DaemonGate {
    transport: Arc<dyn Transport>,
    options: DaemonSecureChannelOptions,
    state: Mutex<GateState>,
    result: Mutex<Option<oneshot::Sender<Result<Pending, SecureChannelError>>>>,
}

type Accepted = (Arc<dyn SecureChannel>, Arc<dyn TransportHandler>);

/// Secures a transport as the responder. The transport handler is installed before
/// this returns; the future resolves once the peer's hello has been accepted and
/// the ready sent. It fails with [`SecureChannelError::Rejected`] when policy
/// refuses the peer; either way the caller closes the socket.
pub fn open_daemon_secure_channel(
    transport: Arc<dyn Transport>,
    options: DaemonSecureChannelOptions,
) -> impl Future<Output = Result<Arc<dyn SecureChannel>, SecureChannelError>> + Send {
    let (tx, rx) = oneshot::channel();
    transport.set_handler(Arc::new(DaemonGate {
        transport: transport.clone(),
        options,
        state: Mutex::new(GateState {
            stage: Stage::Hello,
            channel: None,
            closed: false,
        }),
        result: Mutex::new(Some(tx)),
    }));
    async move {
        match rx.await {
            Ok(Ok(pending)) => pending.await,
            Ok(Err(error)) => Err(error),
            Err(_) => Err(Error::new("Connection closed during handshake").into()),
        }
    }
}

enum Hello {
    AmbleV2,
    Endpoint { parsed: Value, text: String },
}

impl DaemonGate {
    fn settle(&self, outcome: Result<Pending, SecureChannelError>) {
        if let Some(tx) = lock(&self.result).take() {
            let _ = tx.send(outcome);
        }
    }

    fn read_hello(&self, message: &TransportMessage) -> Result<Hello, SecureChannelError> {
        if message.is_binary {
            return Err(Error::new("Invalid hello message (binary frame)").into());
        }
        let text = message.data.lossy_text().into_owned();
        let invalid = || Error::new(format!("Invalid hello message: {}", preview_text(&text)));
        let parsed: Value = serde_json::from_str(&text).map_err(|_| invalid())?;
        if is_amble_v2_hello(&parsed) {
            // COMPAT(ambleV2Retirement): v2 admitted until 2026-12-25; refused from that date.
            if amble_v2_retired_at((self.options.clock)()) {
                return Err(retired_error());
            }
            if (self.options.minimum_mode)() == SecurityMode::Protected {
                return Err(protected_required(
                    "client offered only the previous endpoint protocol",
                ));
            }
            return Ok(Hello::AmbleV2);
        }
        if !is_hello_envelope(&parsed) {
            return Err(invalid().into());
        }
        Ok(Hello::Endpoint { parsed, text })
    }

    /// Hands the transport to the v2 implementation and replays the hello to it.
    fn admit_amble_v2(&self, message: TransportMessage) -> Delivery {
        let capture = Arc::new(CaptureTransport {
            inner: self.transport.clone(),
            first: Mutex::new(FirstHandler::Waiting),
        });
        let opening = create_amble_v2_daemon_channel(
            capture.clone(),
            self.options.daemon_key_pair.clone(),
            self.options.events.clone(),
        );
        let delivery = match capture.take() {
            Some(handler) => handler.handle_message(message),
            None => delivered(),
        };
        self.settle(Ok(async move {
            let channel: Arc<dyn SecureChannel> = Arc::new(AmbleV2Inner(opening.await?));
            Ok(channel)
        }
        .boxed()));
        delivery
    }

    async fn accept_protected(
        &self,
        envelope: &Value,
        hello_text: String,
    ) -> Result<Accepted, SecureChannelError> {
        let msg1 = envelope_message(envelope)?;
        let pair = &self.options.daemon_key_pair;
        let local_static = NoiseKeyPair {
            public_key: pair.public_key,
            secret_key: pair.secret_key,
        };
        let mut noise = create_noise_responder(NoiseResponderOptions {
            local_static: &local_static,
            prologue: NOISE_PROLOGUE,
            ephemeral: None,
        })?;
        let binary_ciphertext = decode_params(&noise.read_message(&msg1)?)?;
        let msg2 = noise.write_message(&encode_params(binary_ciphertext))?;
        let ready_text = format!(
            r#"{{"type":"e2ee_ready","protected":{{"v":{PROTECTED_ENVELOPE_VERSION},"message":{}}}}}"#,
            Value::from(bytes_to_base64(&msg2)),
        );
        self.transport.send(Frame::Text(ready_text.clone())).await?;
        let keys = noise.split()?;
        let channel = ProtectedChannel::new(
            self.transport.clone(),
            self.options.events.clone(),
            keys.send,
            keys.receive,
            binary_ciphertext,
            Some(RetryTranscript {
                hello_text,
                ready_text,
            }),
            DAEMON_RECORD_FAILURE_CLOSE_CODE,
        );
        Ok((channel.clone(), channel))
    }

    async fn accept_legacy(&self, hello: &Value) -> Result<Accepted, SecureChannelError> {
        if (self.options.minimum_mode)() == SecurityMode::Protected {
            return Err(protected_required(
                "client offered only legacy endpoint security",
            ));
        }
        let pair = &self.options.daemon_key_pair;
        let key = hello.get("key").and_then(Value::as_str).unwrap_or_default();
        let shared_key = derive_shared_key(&pair.secret_key, &import_public_key(key)?)?;
        let binary_ciphertext = supports_binary_ciphertext(hello);
        self.transport
            .send(Frame::Text(ready_text(binary_ciphertext)))
            .await?;
        let channel = EncryptedChannel::detached(
            self.transport.clone(),
            shared_key,
            self.options.events.clone(),
            EncryptedChannelOptions {
                daemon_key_pair: Some(pair.clone()),
                binary_ciphertext,
            },
        );
        channel.set_state(ChannelState::Open);
        Ok((channel.clone(), channel))
    }

    fn open(&self, (channel, handler): Accepted) {
        lock(&self.state).channel = Some(handler.clone());
        self.options.events.open();

        // Deliver what arrived meanwhile, in order, before handing over the transport.
        let closed = loop {
            let batch = {
                let mut state = lock(&self.state);
                match &mut state.stage {
                    Stage::Buffering(buffered) if !buffered.is_empty() => std::mem::take(buffered),
                    _ => {
                        state.stage = Stage::Live;
                        break state.closed;
                    }
                }
            };
            for message in batch {
                drop(handler.clone().handle_message(message));
            }
        };
        // A closed transport delivers nothing more and has dropped its handler.
        if !closed {
            self.transport.set_handler(handler);
        }
        self.settle(Ok(std::future::ready(Ok(channel)).boxed()));
    }
}

impl TransportHandler for DaemonGate {
    fn handle_message(self: Arc<Self>, message: TransportMessage) -> Delivery {
        {
            let mut state = lock(&self.state);
            match &mut state.stage {
                Stage::Hello => {}
                Stage::Buffering(buffered) => {
                    buffered.push(message);
                    return delivered();
                }
                Stage::Live => {
                    let channel = state.channel.clone();
                    drop(state);
                    return match channel {
                        Some(channel) => channel.handle_message(message),
                        None => delivered(),
                    };
                }
            }
        }
        match self.read_hello(&message) {
            Ok(Hello::AmbleV2) => self.admit_amble_v2(message),
            Ok(Hello::Endpoint { parsed, text }) => {
                lock(&self.state).stage = Stage::Buffering(Vec::new());
                eager(async move {
                    let accepted = match parsed.get("protected") {
                        Some(envelope) => self.accept_protected(envelope, text).await,
                        None => self.accept_legacy(&parsed).await,
                    };
                    match accepted {
                        Ok(accepted) => self.open(accepted),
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
        let channel = {
            let mut state = lock(&self.state);
            state.closed = true;
            state.channel.clone()
        };
        match channel {
            Some(channel) => channel.handle_close(code, reason),
            None => self.settle(Err(Error::new(format!(
                "Connection closed during handshake: {code} {reason}"
            ))
            .into())),
        }
    }

    fn handle_error(self: Arc<Self>, error: Error) {
        let channel = lock(&self.state).channel.clone();
        match channel {
            Some(channel) => channel.handle_error(error),
            None => self.settle(Err(error.into())),
        }
    }
}

enum FirstHandler {
    Waiting,
    Captured(Arc<dyn TransportHandler>),
    Taken,
}

/// Records the first handler installed on a transport, so a frame that already
/// arrived can be replayed to it. Later handlers pass straight through and are
/// not retained.
struct CaptureTransport {
    inner: Arc<dyn Transport>,
    first: Mutex<FirstHandler>,
}

impl CaptureTransport {
    fn take(&self) -> Option<Arc<dyn TransportHandler>> {
        match std::mem::replace(&mut *lock(&self.first), FirstHandler::Taken) {
            FirstHandler::Captured(handler) => Some(handler),
            FirstHandler::Waiting | FirstHandler::Taken => None,
        }
    }
}

impl Transport for CaptureTransport {
    fn send(&self, data: Frame) -> SendFuture {
        self.inner.send(data)
    }

    fn close(&self, code: u16, reason: &str) {
        self.inner.close(code, reason);
    }

    fn set_handler(&self, handler: Arc<dyn TransportHandler>) {
        {
            let mut first = lock(&self.first);
            if matches!(*first, FirstHandler::Waiting) {
                *first = FirstHandler::Captured(handler.clone());
            }
        }
        self.inner.set_handler(handler);
    }
}

// ---------------------------------------------------------------------------
// Protected records
// ---------------------------------------------------------------------------

struct RetryTranscript {
    hello_text: String,
    ready_text: String,
}

/// Protected records over an open transport. Every inbound record is
/// authenticated and framing-checked before delivery; any failure closes the
/// channel and clears the keys.
struct ProtectedChannel {
    transport: Arc<dyn Transport>,
    events: SecureChannelEvents,
    /// Held while a record is handed to the transport, so nonce order is wire order.
    sender: Mutex<CipherState>,
    receiver: Mutex<CipherState>,
    binary_ciphertext: bool,
    /// Daemon side only: the exact transcript used to answer identical retries.
    retry: Option<RetryTranscript>,
    failure_close_code: u16,
    closed: AtomicBool,
    on_close: Mutex<Vec<Callback>>,
}

enum Handshake {
    Hello(String),
    Ready,
}

fn plaintext_frame() -> Error {
    Error::new("Received plaintext frame on encrypted channel")
}

/// Classifies plaintext handshake traffic on an open channel; `None` for a record.
fn parse_handshake(data: &Frame) -> Result<Option<Handshake>, Error> {
    let text = data.lossy_text();
    if !js_trim(&text).starts_with('{') {
        return Ok(None);
    }
    let parsed: Value = serde_json::from_str(&text).map_err(|_| plaintext_frame())?;
    match parsed.get("type").and_then(Value::as_str) {
        Some("e2ee_hello") => Ok(Some(Handshake::Hello(text.into_owned()))),
        Some("e2ee_ready") => Ok(Some(Handshake::Ready)),
        // Any other JSON is plaintext app traffic: the peer is not encrypting.
        _ => Err(plaintext_frame()),
    }
}

impl ProtectedChannel {
    fn new(
        transport: Arc<dyn Transport>,
        events: SecureChannelEvents,
        sender: CipherState,
        receiver: CipherState,
        binary_ciphertext: bool,
        retry: Option<RetryTranscript>,
        failure_close_code: u16,
    ) -> Arc<Self> {
        Arc::new(Self {
            transport,
            events,
            sender: Mutex::new(sender),
            receiver: Mutex::new(receiver),
            binary_ciphertext,
            retry,
            failure_close_code,
            closed: AtomicBool::new(false),
            on_close: Mutex::default(),
        })
    }

    fn open_record(&self, message: &TransportMessage) -> Result<Frame, Error> {
        let record = match (&message.data, message.is_binary) {
            (Frame::Binary(bytes), true) => bytes.clone(),
            (Frame::Text(_), true) => {
                return Err(Error::new("Binary WebSocket frame did not contain bytes"))
            }
            (data, false) => base64_to_bytes(&data.lossy_text())?,
        };
        let frame =
            decode_protected_record(&record, &mut lock(&self.receiver)).map_err(noise_error)?;
        Ok(match frame.kind {
            FrameKind::Text => Frame::Text(fatal_utf8(&frame.data)?),
            FrameKind::Binary => Frame::Binary(frame.data),
        })
    }

    fn receive(self: &Arc<Self>, message: &TransportMessage) -> Result<Delivery, Error> {
        let handshake = if message.is_binary {
            None
        } else {
            parse_handshake(&message.data)?
        };
        match handshake {
            None => {
                let plaintext = self.open_record(message)?;
                self.events.message(plaintext);
            }
            // A client ignores a duplicate ready after open.
            Some(Handshake::Ready) => {}
            Some(Handshake::Hello(text)) => {
                // A client never answers hellos.
                let Some(retry) = &self.retry else {
                    return Ok(delivered());
                };
                if text != retry.hello_text {
                    self.fail(
                        REHANDSHAKE_REJECTION_CODE,
                        REHANDSHAKE_MISMATCH_CLOSE_REASON,
                    );
                    return Ok(delivered());
                }
                let sending = self.transport.send(Frame::Text(retry.ready_text.clone()));
                let channel = self.clone();
                return Ok(eager(async move {
                    if let Err(error) = sending.await {
                        channel.fail(channel.failure_close_code, error.message());
                    }
                }));
            }
        }
        Ok(delivered())
    }

    fn is_closed(&self) -> bool {
        self.closed.load(Ordering::SeqCst)
    }

    /// Returns false if the channel was already closed.
    fn mark_closed(&self) -> bool {
        if self.closed.swap(true, Ordering::SeqCst) {
            return false;
        }
        // A send in progress clears its own key when it sees the flag.
        if let Ok(mut sender) = self.sender.try_lock() {
            sender.clear();
        }
        lock(&self.receiver).clear();
        let callbacks = lock(&self.on_close).clone();
        for callback in callbacks {
            callback();
        }
        true
    }

    fn fail(&self, code: u16, reason: &str) {
        if self.mark_closed() {
            self.transport.close(code, reason);
        }
    }
}

impl TransportHandler for ProtectedChannel {
    fn handle_message(self: Arc<Self>, message: TransportMessage) -> Delivery {
        if self.is_closed() {
            return delivered();
        }
        self.receive(&message).unwrap_or_else(|error| {
            self.fail(self.failure_close_code, error.message());
            delivered()
        })
    }

    fn handle_close(self: Arc<Self>, code: u16, reason: &str) {
        self.mark_closed();
        self.events.closed(code, reason);
    }

    fn handle_error(self: Arc<Self>, error: Error) {
        self.events.error(error);
    }
}

impl SecureChannel for ProtectedChannel {
    fn send(&self, data: Frame) -> SendFuture {
        let failed = |error: Error| std::future::ready(Err(error)).boxed();
        let (kind, bytes) = match &data {
            Frame::Text(text) => (FrameKind::Text, text.as_bytes()),
            Frame::Binary(bytes) => (FrameKind::Binary, bytes.as_slice()),
        };
        let mut sender = lock(&self.sender);
        if self.is_closed() {
            return failed(Error::new("Channel not open"));
        }
        let wire = match encode_protected_record(kind, bytes, &mut sender) {
            Ok(wire) => wire,
            Err(error) => {
                drop(sender);
                self.fail(self.failure_close_code, error.message());
                return failed(noise_error(error));
            }
        };
        let sending = self.transport.send(if self.binary_ciphertext {
            Frame::Binary(wire)
        } else {
            Frame::Text(bytes_to_base64(&wire))
        });
        if self.is_closed() {
            sender.clear();
        }
        sending
    }

    fn close_with(&self, code: u16, reason: &str) {
        self.mark_closed();
        self.transport.close(code, reason);
    }

    fn is_open(&self) -> bool {
        !self.is_closed()
    }

    fn security_mode(&self) -> Result<SecurityMode, Error> {
        Ok(SecurityMode::Protected)
    }

    fn outbound_wire_byte_length(&self, data: &Frame) -> usize {
        let wire = record_length(data.byte_length());
        if self.binary_ciphertext {
            wire
        } else {
            base64_length(wire)
        }
    }

    /// Already open, so this runs `callback` now.
    fn on_transition_to_open(&self, callback: Callback) {
        callback();
    }

    fn on_close(&self, callback: Callback) {
        lock(&self.on_close).push(callback);
    }
}

fn record_length(plaintext_bytes: usize) -> usize {
    usize::try_from(protected_record_byte_length(plaintext_bytes as u64)).unwrap_or(usize::MAX)
}

fn base64_length(bytes: usize) -> usize {
    4 * bytes.div_ceil(3)
}

/// Largest plaintext that fits in `wire_bytes` as a base64 text frame in either
/// mode. Callers size payloads before the mode is known, so take the tighter bound.
pub fn max_secured_plaintext_byte_length(wire_bytes: usize) -> usize {
    let legacy = max_base64_encrypted_plaintext_byte_length(wire_bytes)
        .min(amble_v2_max_plaintext_byte_length(wire_bytes));
    let capacity = (wire_bytes / 4) as i64 * 3;
    let mut protected = capacity;
    while protected > 0 {
        let record = protected_record_byte_length(protected as u64) as i64;
        if record <= capacity {
            break;
        }
        protected = capacity - (record - protected);
    }
    legacy.min(protected).max(0) as usize
}

// ---------------------------------------------------------------------------
// Envelope parsing and parameter encoding
// ---------------------------------------------------------------------------

/// `protected` is absent, or `{v: number, message: non-empty string}`.
fn valid_protected(envelope: &Value) -> bool {
    envelope.get("protected").is_none_or(|protected| {
        protected.get("v").is_some_and(Value::is_number)
            && protected
                .get("message")
                .and_then(Value::as_str)
                .is_some_and(|message| !message.is_empty())
    })
}

fn is_hello_envelope(value: &Value) -> bool {
    value.get("type").is_some_and(|t| t == "e2ee_hello")
        && value
            .get("key")
            .and_then(Value::as_str)
            .is_some_and(|key| !js_trim(key).is_empty())
        && valid_capabilities(value)
        && valid_protected(value)
}

fn is_amble_v2_hello(value: &Value) -> bool {
    value.get("type").is_some_and(|t| t == "e2ee_hello")
        && value.get("version").and_then(Value::as_f64) == Some(2.0)
        && value.get("protected").is_none()
        && value.get("nonce").is_some_and(Value::is_string)
}

/// Checks the envelope version and decodes its Noise message.
fn envelope_message(envelope: &Value) -> Result<Vec<u8>, Error> {
    if envelope.get("v").and_then(Value::as_f64) != Some(f64::from(PROTECTED_ENVELOPE_VERSION)) {
        return Err(Error::new("unsupported protected envelope version"));
    }
    let message = envelope.get("message").and_then(Value::as_str);
    base64_to_bytes(message.unwrap_or_default())
}

fn encode_params(binary_ciphertext: bool) -> [u8; 2] {
    let flags = if binary_ciphertext {
        PARAM_FLAG_BINARY_CIPHERTEXT
    } else {
        0
    };
    [PARAMS_VERSION, flags]
}

/// Returns whether binary ciphertext was selected.
fn decode_params(payload: &[u8]) -> Result<bool, NoiseProtocolError> {
    let &[version, flags] = payload else {
        return Err(NoiseProtocolError::new("invalid parameter payload"));
    };
    if version != PARAMS_VERSION {
        return Err(NoiseProtocolError::new("unsupported parameter version"));
    }
    if flags & !PARAM_FLAG_BINARY_CIPHERTEXT != 0 {
        return Err(NoiseProtocolError::new("reserved parameter flag set"));
    }
    Ok(flags & PARAM_FLAG_BINARY_CIPHERTEXT != 0)
}
