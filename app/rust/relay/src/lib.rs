//! Amble encrypted relay channels: the Rust port of part of `app/packages/relay`.
//!
//! Wire behaviour (byte layouts, base64 forms, JSON shapes, close codes and reasons,
//! error texts, timers) matches the TypeScript implementation.
//!
//! Channel constructors spawn timers and queues, so they must be called inside a
//! Tokio runtime.

#[cfg(test)]
extern crate self as amble_relay;

pub mod amble_v2_channel;
pub mod amble_v2_record;
pub mod base64;
pub mod crypto;
pub mod e2ee_diagnostics;
pub mod encrypted_channel;
mod error;
mod random;
pub mod secure_channel;
mod transport;
pub mod types;
#[cfg(test)]
mod vector_tests;

pub use amble_relay_pairing::client_identity::{
    create_signing_identity, identity_authority_digest, identity_from_seed,
    perform_identity_operation, sign_client_identity, verify_client_identity, IdentityContext,
    IdentityError, IdentityOptions, SigningIdentity,
};
pub use amble_v2_channel::{
    create_amble_v2_client_channel, create_amble_v2_daemon_channel, AmbleV2Channel,
};
pub use crypto::{
    decrypt, derive_shared_key, encrypt, export_public_key, export_secret_key, generate_key_pair,
    import_public_key, import_secret_key, KeyPair, SharedKey,
};
pub use e2ee_diagnostics::{e2ee_diagnostic_reason, with_e2ee_diagnostic, E2eeDiagnosticReason};
pub use encrypted_channel::{
    base64_encrypted_wire_byte_length, create_client_channel, create_daemon_channel,
    max_base64_encrypted_plaintext_byte_length, ChannelState, EncryptedChannel,
    EncryptedChannelEvents, EncryptedChannelOptions,
};
pub use error::Error;
pub use secure_channel::{
    amble_v2_retired_at, max_secured_plaintext_byte_length, open_client_secure_channel,
    open_daemon_secure_channel, system_clock, Callback, ClientSecureChannelOptions, Clock,
    DaemonSecureChannelOptions, PeerProtocol, SecureChannel, SecureChannelError,
    SecureChannelEvents, SecureChannelRejectedError, SecurityMode, AMBLE_V2_RETIREMENT_DATE,
    PROTECTED_HANDSHAKE_FAILED_CLOSE_CODE, PROTECTED_MODE_REQUIRED_CLOSE_CODE,
    PROTECTED_MODE_REQUIRED_CLOSE_REASON, PROTECTED_RECORD_FAILED_CLOSE_CODE,
};
pub use transport::{Delivery, Frame, SendFuture, Transport, TransportHandler, TransportMessage};
pub use types::{ConnectionRole, RelaySessionAttachment, RelayVersion};
