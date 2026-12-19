//! Conforming `Noise_NK_25519_ChaChaPoly_SHA256` (Noise Protocol Framework rev 34).
//!
//! The pattern is executed token by token from its definition, so the vector
//! tests exercise the same code path as production. Only NK is provided; the
//! daemon's static X25519 key is the responder's `s`, known to the initiator
//! from pairing.
//!
//! ```text
//! NK:
//!   <- s
//!   ...
//!   -> e, es
//!   <- e, ee
//! ```
//!
//! A failed handshake call does not roll back the handshake state. Discard the
//! handshake after any error.

mod cipher_state;
mod symmetric_state;

use std::fmt;

use x25519_dalek::{x25519, X25519_BASEPOINT_BYTES};
use zeroize::{Zeroize, ZeroizeOnDrop, Zeroizing};

pub use cipher_state::{CipherState, NoiseProtocolError, NOISE_MAX_MESSAGE_BYTES, NOISE_TAG_BYTES};
use symmetric_state::SymmetricState;

/// Full Noise protocol name.
pub const NOISE_NK_PROTOCOL_NAME: &str = "Noise_NK_25519_ChaChaPoly_SHA256";
/// Length of an X25519 public or secret key.
pub const DH_BYTES: usize = 32;

/// An X25519 key pair. The secret key is wiped on drop and never printed.
#[derive(Clone, Zeroize, ZeroizeOnDrop)]
pub struct NoiseKeyPair {
    pub public_key: [u8; DH_BYTES],
    pub secret_key: [u8; DH_BYTES],
}

impl NoiseKeyPair {
    /// Derives the key pair for a secret key.
    pub fn from_secret_key(secret_key: [u8; DH_BYTES]) -> Self {
        Self {
            public_key: x25519(secret_key, X25519_BASEPOINT_BYTES),
            secret_key,
        }
    }
}

impl fmt::Debug for NoiseKeyPair {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("NoiseKeyPair")
            .field("public_key", &self.public_key)
            .finish_non_exhaustive()
    }
}

/// Input to [`create_noise_initiator`].
pub struct NoiseInitiatorOptions<'a> {
    /// Responder's static public key, trusted out of band.
    pub remote_static: &'a [u8],
    pub prologue: &'a [u8],
    /// Test injection only; production passes `None` for a fresh ephemeral.
    pub ephemeral: Option<NoiseKeyPair>,
}

/// Input to [`create_noise_responder`].
pub struct NoiseResponderOptions<'a> {
    pub local_static: &'a NoiseKeyPair,
    pub prologue: &'a [u8],
    /// Test injection only; production passes `None` for a fresh ephemeral.
    pub ephemeral: Option<NoiseKeyPair>,
}

/// Transport ciphers, oriented for the side that called [`NoiseHandshake::split`].
#[derive(Debug)]
pub struct TransportKeys {
    pub send: CipherState,
    pub receive: CipherState,
}

#[derive(Clone, Copy)]
enum Token {
    E,
    Es,
    Ee,
}

const NK_MESSAGES: [&[Token]; 2] = [&[Token::E, Token::Es], &[Token::E, Token::Ee]];

/// Generates a fresh X25519 key pair from the operating system's random source.
///
/// # Panics
///
/// Panics if the operating system cannot provide randomness.
pub fn generate_noise_key_pair() -> NoiseKeyPair {
    let mut secret_key = Zeroizing::new([0u8; DH_BYTES]);
    getrandom::fill(secret_key.as_mut()).expect("operating system random source failed");
    NoiseKeyPair::from_secret_key(*secret_key)
}

/// Starts a handshake as the initiator.
pub fn create_noise_initiator(
    options: NoiseInitiatorOptions<'_>,
) -> Result<NoiseHandshake, NoiseProtocolError> {
    let remote_static: [u8; DH_BYTES] = options
        .remote_static
        .try_into()
        .map_err(|_| NoiseProtocolError::new("remote static key must be 32 bytes"))?;
    Ok(NoiseHandshake::new(
        true,
        options.prologue,
        &remote_static,
        None,
        Some(remote_static),
        options.ephemeral,
    ))
}

/// Starts a handshake as the responder.
pub fn create_noise_responder(
    options: NoiseResponderOptions<'_>,
) -> Result<NoiseHandshake, NoiseProtocolError> {
    Ok(NoiseHandshake::new(
        false,
        options.prologue,
        &options.local_static.public_key,
        Some(options.local_static.clone()),
        None,
        options.ephemeral,
    ))
}

/// One side of an NK handshake.
pub struct NoiseHandshake {
    symmetric: SymmetricState,
    initiator: bool,
    s: Option<NoiseKeyPair>,
    e: Option<NoiseKeyPair>,
    rs: Option<[u8; DH_BYTES]>,
    re: Option<[u8; DH_BYTES]>,
    message_index: usize,
    finished: bool,
}

impl NoiseHandshake {
    fn new(
        initiator: bool,
        prologue: &[u8],
        responder_static: &[u8; DH_BYTES],
        s: Option<NoiseKeyPair>,
        rs: Option<[u8; DH_BYTES]>,
        e: Option<NoiseKeyPair>,
    ) -> Self {
        let mut symmetric = SymmetricState::new(NOISE_NK_PROTOCOL_NAME);
        symmetric.mix_hash(prologue);
        // Pre-message "<- s": the responder's static public key.
        symmetric.mix_hash(responder_static);
        Self {
            symmetric,
            initiator,
            s,
            e,
            rs,
            re: None,
            message_index: 0,
            finished: false,
        }
    }

    /// Builds the next handshake message this side is due to write.
    pub fn write_message(&mut self, payload: &[u8]) -> Result<Vec<u8>, NoiseProtocolError> {
        let tokens = self.next_tokens(self.initiator)?;
        let mut message = Vec::new();
        for token in tokens {
            match token {
                Token::E => {
                    let public_key = self
                        .e
                        .get_or_insert_with(generate_noise_key_pair)
                        .public_key;
                    message.extend_from_slice(&public_key);
                    self.symmetric.mix_hash(&public_key);
                }
                Token::Es => self.mix_es()?,
                Token::Ee => self.mix_ee()?,
            }
        }
        message.extend(self.symmetric.encrypt_and_hash(payload)?);
        check_message_length(&message)?;
        self.message_index += 1;
        Ok(message)
    }

    /// Consumes the next handshake message this side is due to read; returns its payload.
    pub fn read_message(&mut self, message: &[u8]) -> Result<Vec<u8>, NoiseProtocolError> {
        check_message_length(message)?;
        let tokens = self.next_tokens(!self.initiator)?;
        let mut rest = message;
        for token in tokens {
            match token {
                Token::E => {
                    let (re, tail) = rest
                        .split_first_chunk::<DH_BYTES>()
                        .ok_or(NoiseProtocolError::new("handshake message truncated"))?;
                    rest = tail;
                    self.re = Some(*re);
                    self.symmetric.mix_hash(re);
                }
                Token::Es => self.mix_es()?,
                Token::Ee => self.mix_ee()?,
            }
        }
        let payload = self.symmetric.decrypt_and_hash(rest)?;
        self.message_index += 1;
        Ok(payload)
    }

    /// True once both handshake messages have been processed.
    pub fn is_complete(&self) -> bool {
        self.message_index >= NK_MESSAGES.len()
    }

    /// The current handshake hash.
    pub fn handshake_hash(&self) -> [u8; 32] {
        self.symmetric.handshake_hash()
    }

    /// Derives transport keys, oriented for this side. Ends the handshake state.
    pub fn split(&mut self) -> Result<TransportKeys, NoiseProtocolError> {
        if !self.is_complete() {
            return Err(NoiseProtocolError::new("handshake incomplete"));
        }
        if self.finished {
            return Err(NoiseProtocolError::new("handshake already split"));
        }
        self.finished = true;
        let (c1, c2) = self.symmetric.split();
        self.e = None;
        let (send, receive) = if self.initiator { (c1, c2) } else { (c2, c1) };
        Ok(TransportKeys { send, receive })
    }

    fn next_tokens(
        &self,
        expected_writer_is_initiator: bool,
    ) -> Result<&'static [Token], NoiseProtocolError> {
        if self.is_complete() || self.finished {
            return Err(NoiseProtocolError::new("handshake complete"));
        }
        if self.message_index.is_multiple_of(2) != expected_writer_is_initiator {
            return Err(NoiseProtocolError::new("handshake message out of turn"));
        }
        Ok(NK_MESSAGES[self.message_index])
    }

    fn mix_es(&mut self) -> Result<(), NoiseProtocolError> {
        if self.initiator {
            mix_dh(&mut self.symmetric, self.e.as_ref(), self.rs.as_ref())
        } else {
            mix_dh(&mut self.symmetric, self.s.as_ref(), self.re.as_ref())
        }
    }

    fn mix_ee(&mut self) -> Result<(), NoiseProtocolError> {
        mix_dh(&mut self.symmetric, self.e.as_ref(), self.re.as_ref())
    }
}

fn mix_dh(
    symmetric: &mut SymmetricState,
    local: Option<&NoiseKeyPair>,
    remote: Option<&[u8; DH_BYTES]>,
) -> Result<(), NoiseProtocolError> {
    let (Some(local), Some(remote)) = (local, remote) else {
        return Err(NoiseProtocolError::new("missing DH key"));
    };
    let shared = Zeroizing::new(x25519(local.secret_key, *remote));
    // Low-order remote keys produce an all-zero shared secret.
    if shared.iter().fold(0, |acc, byte| acc | byte) == 0 {
        return Err(NoiseProtocolError::new("invalid DH public key"));
    }
    symmetric.mix_key(shared.as_ref());
    Ok(())
}

fn check_message_length(message: &[u8]) -> Result<(), NoiseProtocolError> {
    if message.len() > NOISE_MAX_MESSAGE_BYTES {
        return Err(NoiseProtocolError::new("handshake message too large"));
    }
    Ok(())
}
