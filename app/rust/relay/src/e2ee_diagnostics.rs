//! Local diagnostic metadata only; never serialized into encrypted protocol messages.

use crate::amble_v2_record::{E2EE_HANDSHAKE_TIMEOUT, E2EE_UPDATE_REQUIRED};
use crate::error::Error;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum E2eeDiagnosticReason {
    VersionMismatch,
    HandshakeMismatch,
    DecryptAuthFailure,
    MalformedFrame,
    ClosedDuringHandshake,
    HandshakeTimeout,
    TransportFailure,
    ProtocolError,
}

impl E2eeDiagnosticReason {
    /// The TypeScript string form.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::VersionMismatch => "version_mismatch",
            Self::HandshakeMismatch => "handshake_mismatch",
            Self::DecryptAuthFailure => "decrypt_auth_failure",
            Self::MalformedFrame => "malformed_frame",
            Self::ClosedDuringHandshake => "closed_during_handshake",
            Self::HandshakeTimeout => "handshake_timeout",
            Self::TransportFailure => "transport_failure",
            Self::ProtocolError => "protocol_error",
        }
    }
}

pub fn with_e2ee_diagnostic(mut error: Error, reason: E2eeDiagnosticReason) -> Error {
    error.reason = Some(reason);
    error
}

pub fn e2ee_diagnostic_reason(error: &Error) -> E2eeDiagnosticReason {
    match error.message() {
        E2EE_UPDATE_REQUIRED => E2eeDiagnosticReason::VersionMismatch,
        E2EE_HANDSHAKE_TIMEOUT => E2eeDiagnosticReason::HandshakeTimeout,
        _ => error.reason.unwrap_or(E2eeDiagnosticReason::ProtocolError),
    }
}
