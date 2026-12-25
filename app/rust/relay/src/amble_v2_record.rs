//! Amble relay v2 record: a 44-byte header plus payload, sealed with [`encrypt`].
//!
//! `[version][kind][direction][0][sequence u64 BE][session (32)][payload]`

use crate::crypto::{decrypt, encrypt, SharedKey};
use crate::e2ee_diagnostics::{with_e2ee_diagnostic, E2eeDiagnosticReason};
use crate::error::Error;

pub const E2EE_VERSION: u8 = 2;
pub const RECORD_HEADER_BYTES: usize = 44;
pub const E2EE_UPDATE_REQUIRED: &str = "E2EE_UPDATE_REQUIRED";
pub const E2EE_PROTOCOL_ERROR: &str = "E2EE_PROTOCOL_ERROR";
pub const E2EE_HANDSHAKE_TIMEOUT: &str = "E2EE_HANDSHAKE_TIMEOUT";
/// Sequences stay within JavaScript's safe integer range.
pub const MAX_SEQUENCE: u64 = (1 << 53) - 1;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RecordKind {
    /// Daemon's session offer (payload: the client's nonce).
    Offer = 1,
    /// Client's confirmation.
    Confirm = 2,
    /// Daemon's acknowledgement.
    Ack = 3,
    Text = 4,
    Binary = 5,
}

/// The sender of a record.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Direction {
    Client = 1,
    Daemon = 2,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EncryptedRecord {
    pub kind: RecordKind,
    pub direction: Direction,
    pub sequence: u64,
    pub session: [u8; 32],
    pub payload: Vec<u8>,
}

/// Content comparison without an early exit.
pub fn equal_bytes(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b).fold(0, |acc, (x, y)| acc | (x ^ y)) == 0
}

pub fn encode_record(key: &SharedKey, record: &EncryptedRecord) -> Result<Vec<u8>, Error> {
    if record.sequence > MAX_SEQUENCE {
        return Err(Error::new(E2EE_PROTOCOL_ERROR));
    }
    let mut bytes = Vec::with_capacity(RECORD_HEADER_BYTES + record.payload.len());
    bytes.extend_from_slice(&[E2EE_VERSION, record.kind as u8, record.direction as u8, 0]);
    bytes.extend_from_slice(&record.sequence.to_be_bytes());
    bytes.extend_from_slice(&record.session);
    bytes.extend_from_slice(&record.payload);
    Ok(encrypt(key, &bytes))
}

pub fn decode_record(key: &SharedKey, data: &[u8]) -> Result<EncryptedRecord, Error> {
    let bytes = decrypt(key, data)
        .map_err(|e| with_e2ee_diagnostic(e, E2eeDiagnosticReason::DecryptAuthFailure))?;
    parse(&bytes).ok_or_else(|| {
        with_e2ee_diagnostic(
            Error::new(E2EE_PROTOCOL_ERROR),
            E2eeDiagnosticReason::MalformedFrame,
        )
    })
}

fn parse(bytes: &[u8]) -> Option<EncryptedRecord> {
    if bytes.len() < RECORD_HEADER_BYTES || bytes[0] != E2EE_VERSION || bytes[3] != 0 {
        return None;
    }
    let kind = match bytes[1] {
        1 => RecordKind::Offer,
        2 => RecordKind::Confirm,
        3 => RecordKind::Ack,
        4 => RecordKind::Text,
        5 => RecordKind::Binary,
        _ => return None,
    };
    let direction = match bytes[2] {
        1 => Direction::Client,
        2 => Direction::Daemon,
        _ => return None,
    };
    let sequence = u64::from_be_bytes(bytes[4..12].try_into().ok()?);
    if sequence > MAX_SEQUENCE {
        return None;
    }
    Some(EncryptedRecord {
        kind,
        direction,
        sequence,
        session: bytes[12..44].try_into().ok()?,
        payload: bytes[44..].to_vec(),
    })
}
